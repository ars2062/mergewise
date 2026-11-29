import { rm } from 'node:fs/promises';

import {
  type AuditLogDto,
  installCodePluginBodySchema,
  installSkillPackBodySchema,
  PLUGIN_PRESETS,
  type PluginDto,
  type PluginsDto,
  type ProjectSkillDto,
  setSkillModeBodySchema,
  updatePluginBodySchema,
} from '@mergewise/shared';
import type { FastifyInstance } from 'fastify';
import type { DataSource } from 'typeorm';
import { z } from 'zod';

import { recordAudit } from '../audit/audit.service.js';
import { currentUser, requireRole } from '../auth/index.js';
import { AuditLog } from '../db/entities/audit-log.entity.js';
import { Plugin } from '../db/entities/plugin.entity.js';
import { Project } from '../db/entities/project.entity.js';
import { Skill } from '../db/entities/skill.entity.js';
import { SkillSetting } from '../db/entities/skill-setting.entity.js';
import { env } from '../env.js';
import { installCodePlugin } from '../plugins/code-plugin.service.js';
import {
  codePluginError,
  codePluginModule,
  reloadCodePlugins,
  settingsJsonSchema,
} from '../plugins/plugin-registry.service.js';
import { installSkillPack } from '../plugins/skill-pack.service.js';

export type PluginsRouteOptions = {
  dataSource: DataSource;
};

const idParamsSchema = z.object({ id: z.uuid() });
const presetParamsSchema = z.object({ id: z.string() });

const CODE_PLUGINS_OFF = {
  message:
    'Code plugins are turned off. Set ALLOW_CODE_PLUGINS=true on the server to allow them.',
};

/**
 * Registers plugin management: list, install skill packs (git, presets) and code plugins (npm),
 * update, enable, configure, uninstall, and per-project skill modes. Changes are admin-only and
 * recorded in the audit log; maintainers can set a project's skill modes.
 */
export const pluginsRoute = async (
  app: FastifyInstance,
  options: PluginsRouteOptions,
) => {
  const { dataSource } = options;
  const plugins = dataSource.getRepository(Plugin);
  const skills = dataSource.getRepository(Skill);
  const settings = dataSource.getRepository(SkillSetting);
  const admin = { preHandler: requireRole('admin') };

  const toDto = (plugin: Plugin, pluginSkills: Skill[]): PluginDto => {
    const module = plugin.kind === 'code' ? codePluginModule(plugin.id) : null;
    return {
      id: plugin.id,
      kind: plugin.kind,
      name: plugin.name,
      source: plugin.source,
      ref: plugin.ref,
      pinned: plugin.pinned,
      integrity: plugin.integrity,
      isEnabled: plugin.isEnabled,
      skills: pluginSkills
        .filter((skill) => skill.pluginId === plugin.id)
        .map((skill) => ({
          id: skill.id,
          name: skill.name,
          description: skill.description,
          mode: skill.mode,
          files: Object.keys(skill.files),
        })),
      settingsSchema: settingsJsonSchema(module),
      settings: plugin.settings,
      loadError: plugin.kind === 'code' ? codePluginError(plugin.id) : null,
      installedAt: plugin.createdAt.toISOString(),
    };
  };

  const audit = (
    request: Parameters<typeof currentUser>[0],
    action: string,
    target: string,
    details?: Record<string, unknown>,
  ) =>
    recordAudit(dataSource, {
      actorId: currentUser(request).id,
      action,
      target,
      details,
    });

  app.get('/api/plugins', admin, async (): Promise<PluginsDto> => {
    const [list, allSkills] = await Promise.all([
      plugins.find({ order: { name: 'ASC' } }),
      skills.find({ order: { name: 'ASC' } }),
    ]);
    return {
      isCodePluginsAllowed: env.ALLOW_CODE_PLUGINS,
      presets: PLUGIN_PRESETS,
      plugins: list.map((plugin) => toDto(plugin, allSkills)),
    };
  });

  app.post('/api/plugins/skill-packs', admin, async (request, reply) => {
    const body = installSkillPackBodySchema.parse(request.body);
    const plugin = await installSkillPack(dataSource, body);
    await audit(request, 'plugin.install', plugin.name, {
      kind: 'skill-pack',
      source: body.gitUrl,
      ref: body.ref,
      pinned: plugin.pinned,
    });
    return reply
      .code(201)
      .send(toDto(plugin, await skills.findBy({ pluginId: plugin.id })));
  });

  app.post('/api/plugins/presets/:id', admin, async (request, reply) => {
    const { id } = presetParamsSchema.parse(request.params);
    const preset = PLUGIN_PRESETS.find((item) => item.id === id);
    if (!preset) return reply.code(404).send({ message: 'Unknown preset' });
    const plugin = await installSkillPack(dataSource, preset);
    await audit(request, 'plugin.install', plugin.name, {
      kind: 'skill-pack',
      preset: preset.id,
      pinned: plugin.pinned,
    });
    return reply
      .code(201)
      .send(toDto(plugin, await skills.findBy({ pluginId: plugin.id })));
  });

  app.post('/api/plugins/code', admin, async (request, reply) => {
    if (!env.ALLOW_CODE_PLUGINS) return reply.code(403).send(CODE_PLUGINS_OFF);
    const body = installCodePluginBodySchema.parse(request.body);
    const installed = await installCodePlugin(body.spec);
    const existing = await plugins.findOneBy({ name: installed.packageName });
    if (existing && existing.kind !== 'code') {
      await rm(installed.installDir, { recursive: true, force: true });
      return reply
        .code(409)
        .send({ message: `A skill pack named ${existing.name} is installed` });
    }
    const plugin = await plugins.save({
      ...existing,
      kind: 'code',
      name: installed.packageName,
      source: body.spec,
      ref: null,
      pinned: installed.version,
      integrity: installed.integrity,
      installDir: installed.installDir,
      isEnabled: existing?.isEnabled ?? false,
    });
    if (existing?.installDir && existing.installDir !== installed.installDir) {
      await rm(existing.installDir, { recursive: true, force: true });
    }
    await reloadCodePlugins(dataSource);
    await audit(request, 'plugin.install', plugin.name, {
      kind: 'code',
      spec: body.spec,
      version: installed.version,
      integrity: installed.integrity,
    });
    return reply.code(201).send(toDto(plugin, []));
  });

  app.post('/api/plugins/:id/update', admin, async (request, reply) => {
    const { id } = idParamsSchema.parse(request.params);
    const plugin = await plugins.findOneBy({ id });
    if (!plugin) return reply.code(404).send({ message: 'Plugin not found' });
    if (plugin.kind !== 'skill-pack') {
      return reply
        .code(400)
        .send({ message: 'Reinstall code plugins with a new version instead' });
    }
    const updated = await installSkillPack(dataSource, {
      gitUrl: plugin.source,
      ref: plugin.ref ?? 'HEAD',
      skills: Object.fromEntries(
        (await skills.findBy({ pluginId: id })).map((s) => [s.name, s.mode]),
      ),
    });
    await audit(request, 'plugin.update', plugin.name, {
      from: plugin.pinned,
      to: updated.pinned,
    });
    return toDto(updated, await skills.findBy({ pluginId: id }));
  });

  app.patch('/api/plugins/:id', admin, async (request, reply) => {
    const { id } = idParamsSchema.parse(request.params);
    const body = updatePluginBodySchema.parse(request.body);
    const plugin = await plugins.findOneBy({ id });
    if (!plugin) return reply.code(404).send({ message: 'Plugin not found' });
    if (body.settings) {
      const schema = codePluginModule(id)?.settingsSchema;
      const parsed = schema?.safeParse(body.settings);
      if (parsed && !parsed.success) {
        return reply.code(400).send({
          message: parsed.error.issues
            .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
            .join('; '),
        });
      }
      plugin.settings = body.settings;
    }
    if (body.isEnabled !== undefined) plugin.isEnabled = body.isEnabled;
    await plugins.save(plugin);
    await audit(request, 'plugin.change', plugin.name, {
      ...(body.isEnabled !== undefined && { isEnabled: body.isEnabled }),
      ...(body.settings && { settingKeys: Object.keys(body.settings) }),
    });
    return toDto(plugin, await skills.findBy({ pluginId: id }));
  });

  app.delete('/api/plugins/:id', admin, async (request, reply) => {
    const { id } = idParamsSchema.parse(request.params);
    const plugin = await plugins.findOneBy({ id });
    if (!plugin) return reply.code(404).send({ message: 'Plugin not found' });
    await plugins.delete({ id });
    if (plugin.installDir) {
      await rm(plugin.installDir, { recursive: true, force: true });
      await reloadCodePlugins(dataSource);
    }
    await audit(request, 'plugin.uninstall', plugin.name, {
      pinned: plugin.pinned,
    });
    return reply.code(204).send();
  });

  app.put(
    '/api/skills/:id/mode',
    { preHandler: requireRole('maintainer') },
    async (request, reply) => {
      const { id } = idParamsSchema.parse(request.params);
      const body = setSkillModeBodySchema.parse(request.body);
      const skill = await skills.findOne({
        where: { id },
        relations: { plugin: true },
      });
      if (!skill) return reply.code(404).send({ message: 'Skill not found' });

      if (!body.projectId) {
        if (currentUser(request).role !== 'admin') {
          return reply
            .code(403)
            .send({ message: 'Only admins change global skill modes' });
        }
        if (body.mode === 'inherit') {
          return reply
            .code(400)
            .send({ message: 'inherit is only for projects' });
        }
        await skills.save({ ...skill, mode: body.mode });
        await audit(
          request,
          'skill.mode',
          `${skill.plugin.name}/${skill.name}`,
          {
            mode: body.mode,
          },
        );
        return reply.code(204).send();
      }

      const existing = await settings.findOneBy({
        skillId: id,
        projectId: body.projectId,
      });
      if (body.mode === 'inherit') {
        if (existing) await settings.remove(existing);
      } else {
        await settings.save({
          ...existing,
          skillId: id,
          projectId: body.projectId,
          mode: body.mode,
        });
      }
      return reply.code(204).send();
    },
  );

  app.get(
    '/api/projects/:id/skills',
    { preHandler: requireRole('viewer') },
    async (request, reply): Promise<ProjectSkillDto[] | undefined> => {
      const { id } = idParamsSchema.parse(request.params);
      if (!(await dataSource.getRepository(Project).existsBy({ id }))) {
        return reply.code(404).send({ message: 'Project not found' });
      }
      const [all, overrides] = await Promise.all([
        skills.find({ relations: { plugin: true }, order: { name: 'ASC' } }),
        settings.findBy({ projectId: id }),
      ]);
      const override = new Map(overrides.map((o) => [o.skillId, o.mode]));
      return all
        .filter((skill) => skill.plugin.isEnabled)
        .map((skill) => ({
          id: skill.id,
          name: skill.name,
          description: skill.description,
          pluginName: skill.plugin.name,
          globalMode: skill.mode,
          projectMode: override.get(skill.id) ?? null,
        }));
    },
  );

  app.get('/api/audit-log', admin, async (): Promise<AuditLogDto[]> => {
    const rows = await dataSource.getRepository(AuditLog).find({
      relations: { actor: true },
      order: { createdAt: 'DESC' },
      take: 200,
    });
    return rows.map((row) => ({
      id: row.id,
      actorName: row.actor?.name ?? null,
      action: row.action,
      target: row.target,
      details: row.details,
      createdAt: row.createdAt.toISOString(),
    }));
  });
};
