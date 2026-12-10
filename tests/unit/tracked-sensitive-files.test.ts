import { describe, expect, it } from 'vitest';
import { isSensitiveTrackedFile } from '../../scripts/check-sensitive-files.mjs';

describe('tracked sensitive-file policy', () => {
  it('rejects local secrets, credentials and Terraform state or variable files', () => {
    for (const name of ['.env', '.env.local', 'secrets/value', 'credentials/value', 'config/private.key', 'x.tfstate.backup', 'prod.tfvars', 'prod.tfvars.json']) expect(isSensitiveTrackedFile(name)).toBe(true);
    expect(isSensitiveTrackedFile('.env.example')).toBe(false);
    expect(isSensitiveTrackedFile('prod.tfvars.example')).toBe(false);
    expect(isSensitiveTrackedFile('package-lock.json')).toBe(false);
  });
});
