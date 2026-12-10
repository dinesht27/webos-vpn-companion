# 9. Security and Sensitive Data Baseline

Apply these rules before adding application code. Preventing accidental
disclosure is easier than cleaning it from Git history later.

## Files that must never be committed

The root `.gitignore` excludes:

- `.venv/`
- `.env` and environment-specific `.env.*` files
- Private keys and certificates
- Credential and secrets directories
- Local logs and temporary files
- Node modules and build output
- Terraform state and variable files
- WebOS packages

Commit `pyproject.toml` and `uv.lock`. Do not commit `.venv/`.

## Safe configuration pattern

Commit a placeholder file:

```text
.env.example
```

Never put real values in it. Use names only:

```dotenv
API_BASE_URL=
DATABASE_URL=
CONTROL_API_TOKEN=
WIREGUARD_ENDPOINT=
```

Keep actual values in a local `.env` file or a managed secret store. The
application must fail clearly when a required value is missing.

## Sensitive data categories

Treat these as sensitive:

- Usernames and email addresses.
- Home, office, and cloud IP addresses.
- Local filesystem paths containing usernames.
- API tokens, JWT signing keys, passwords, and database URLs.
- WireGuard private keys and preshared keys.
- Device identifiers and session identifiers.
- Screenshots or logs containing any of the above.

Do not use real personal data in fixtures. Use values such as
`user@example.invalid`, `192.0.2.10`, and `/workspace/project`.

## Redaction rules

Regex checks are useful guardrails, but they are not a complete security
boundary. Redact at the point where data enters logs and test artifacts.

At minimum, redact:

```regex
(?i)(authorization|token|password|secret|private[_-]?key|preshared[_-]?key)\s*[:=]\s*["']?[^"',\s]+
```

```regex
-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----
```

```regex
(?i)(/home/|/Users/|C:\\Users\\)[^ \n"'`]+
```

```regex
\b(?:[A-Za-z0-9._%+-]+)@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b
```

Do not rely on these expressions to validate authorization or to decide
whether data is safe. Use structured redaction with explicit sensitive field
names as the primary mechanism.

## Logging guardrails

- Use structured logs with an explicit allowlist of fields.
- Never log request headers by default.
- Never log authorization tokens, cookies, private keys, or full database URLs.
- Hash or truncate device and session identifiers.
- Redact before writing to disk or sending telemetry.
- Test redaction with representative values.
- Treat crash dumps and screenshots as sensitive artifacts.

## Git and CI guardrails

Before the first commit:

```bash
git status --short
git check-ignore -v .venv uv.lock .env
```

The expected result is that `.venv/` and `.env` are ignored, while
`pyproject.toml` and `uv.lock` are not ignored.

Add these CI checks before implementation:

- Secret scanning.
- Dependency vulnerability scanning.
- Static analysis.
- Dependency lockfile validation.
- A check that `.env`, private keys, and Terraform state are not tracked.

Recommended tools include Gitleaks or GitHub secret scanning. Review scanner
findings manually; do not bypass a finding without documenting why it is safe.

## Codex guardrails

Add these requirements to the Spec Kit constitution:

1. Never print or expose secrets, credentials, personal usernames, or local
   absolute paths.
2. Use synthetic data in tests and examples.
3. Use an allowlist for log fields.
4. Redact sensitive values before logging or creating artifacts.
5. Do not weaken `.gitignore` rules to make local development easier.
6. Stop and report suspected secret exposure instead of silently continuing.
7. Run secret scanning before declaring a task complete.

## If a secret is committed

Do not only delete the file in a later commit. Immediately:

1. Revoke or rotate the exposed credential.
2. Stop using the compromised key.
3. Remove it from reachable Git history using an approved procedure.
4. Review logs, CI artifacts, and pull requests.
5. Record the incident and corrective action.

## Current verification and operational limits

Local automated tests exercise synthetic cases for rejected authorization, rate limits, secret-file
permissions, redaction, stale observations, incorrect region evidence, probe timeouts, and blocked
routing on simulated failures. The staging rollback command is tested with a fake Docker command.
These tests do not establish that the real firewall, WireGuard installation, local CA, or TV device
is safe. Those host-only checks remain pending in the feature's host verification guide.

The gateway requires reviewed boot-persistent default-deny rules and a kernel-expiring route lease.
A failed connection attempts tunnel teardown while retaining blocked forwarding; a failed teardown
must never restore normal routing. The deployment script attempts the previous reviewed staging
configuration after a failed candidate, but actual rollback remains unverified. If a cloud or local
service is unavailable, expired confirmation must not be presented as connected.

The approved MVP uses a trusted home LAN or dedicated NUC attachment with a static TV IP/MAC
allowlist. Those identifiers can be spoofed; the design does not claim cryptographic TV identity.
The TV contains no credentials. Host secrets, private keys, and crash artifacts remain subject to
all redaction and incident requirements above.
