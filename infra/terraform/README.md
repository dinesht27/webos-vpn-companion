# OCI staging infrastructure draft

This configuration is a reviewable draft; it has not been validated or applied. It requires an
existing VCN and public subnet, a home region in South India, an eligible Ubuntu 24.04 ARM image,
and restricted administrator and home CIDRs. Confirm Always Free eligibility, available capacity,
and current quotas before planning; other resources in the tenancy can affect charges. The NSG
is only one firewall layer; subnet rules and host firewall policy must also be reviewed.

Use the operator's OCI credential configuration; never put credentials, private keys, or personal
addresses in committed files. Terraform state and variable files are sensitive. Run `terraform init`,
`terraform fmt -check`, `terraform validate`, and `terraform plan` in staging when the CLI and
provider are available. Review the plan and rollback procedure before any apply. No application or
VPN services are provisioned by this module; the deployment runtime is not ready for use.
