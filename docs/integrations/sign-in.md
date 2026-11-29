# Sign-in (SSO)

Besides local passwords, people can sign in with an OpenID Connect provider, GitLab or GitHub. Add options under **Settings → Sign-in**. Each one gets a callback URL to register with the provider:

```txt
https://review.example.com/api/auth/sso/<slug>/callback
```

It's built from `PUBLIC_URL`, so set that first.

## How accounts are matched

1. Someone who signed in with this provider before gets their account back.
2. Otherwise, an existing account with the same email is linked, **only if the provider says the email is verified**.
3. Otherwise a new account is created with the option's default role, if _Create accounts on first sign-in_ is on. If it's off, an admin adds people under **Users** first and they link on first sign-in.

**Allowed email domains** limit all three to verified emails on those domains. Roles are managed in mergewise: change them under **Users**.

## Keycloak

1. In your realm, **Clients → Create client**, type OpenID Connect, client authentication on, standard flow on.
2. Valid redirect URI: the callback URL above.
3. In mergewise: kind _OpenID Connect_, issuer `https://keycloak.example.com/realms/<realm>`, the client id and secret from the _Credentials_ tab.

## Authentik

Create an _OAuth2/OpenID Provider_ with the callback as redirect URI and an application for it. Issuer: `https://authentik.example.com/application/o/<application slug>/`.

## Microsoft Entra ID

App registration, platform _Web_, redirect URI = the callback. Create a client secret. Issuer: `https://login.microsoftonline.com/<tenant id>/v2.0`. Add the optional `email` claim and set allowed domains, since Entra may not mark emails as verified for every account type.

## Google

OAuth client of type _Web application_, authorized redirect URI = the callback. Issuer: `https://accounts.google.com`. Use allowed domains to restrict to your Workspace domain.

## GitLab

**Admin → Applications** (instance-wide) or **User settings → Applications**, scopes `openid`, `profile`, `email`, redirect URI = the callback. In mergewise choose _GitLab_ and leave the URL empty for gitlab.com.

## GitHub

**Settings → Developer settings → OAuth Apps → New OAuth App**, authorization callback URL = the callback. mergewise reads the account's **primary, verified** email. For GitHub Enterprise Server, enter its URL.

## Passwords

Password sign-in stays available. People created by SSO have no password and can't use the password form until an admin sets one under **Users**.
