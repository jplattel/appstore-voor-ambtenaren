# Security policy

We are looking for security auditors and penetration testers to validate the security of these apps. You are invited to test them.

## Scope

- The apps in `apps/<slug>/` and the built single-file HTML apps in `dist/apps/<slug>.html`.
- The source code, build pipeline and checks in this repository.
- The offline guarantees: each app is one self-contained HTML file that opens from `file://`, has no external assets and makes no network requests.

## Reporting a vulnerability

Please report vulnerabilities privately, before public disclosure:

- Use GitHub private vulnerability reporting (Security tab → Report a vulnerability) if it is enabled for this repository; or
- email the address in `site.json` (`email`).

Please do not open a public issue containing vulnerability details.

## Testing rules

- Use only test data. Never use real personal data, credentials or production secrets.
- Do not test third-party services or systems you do not own or have permission to test.
- Keep your testing lawful and respectful. We appreciate responsible disclosure and are happy to credit reporters.
