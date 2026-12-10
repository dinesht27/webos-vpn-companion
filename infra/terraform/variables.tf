variable "region" {
  type        = string
  description = "The tenancy home region; confirm South India and Always Free eligibility."
}
variable "compartment_id" { type = string }
variable "vcn_id" { type = string }
variable "subnet_id" { type = string }
variable "availability_domain" { type = string }
variable "ubuntu_image_id" {
  type        = string
  description = "Operator-verified Ubuntu 24.04 ARM image eligible for Always Free."
}
variable "ssh_public_key" {
  type        = string
  description = "Public key only; never supply a private key."
}
variable "admin_cidr" {
  type = string
  validation {
    condition     = can(cidrhost(var.admin_cidr, 0)) && can(regex("^[0-9.]+/(8|9|[12][0-9]|3[0-2])$", var.admin_cidr))
    error_message = "Use a valid restricted administrator CIDR."
  }
}
variable "home_cidr" {
  type = string
  validation {
    condition     = can(cidrhost(var.home_cidr, 0)) && can(regex("^[0-9.]+/(8|9|[12][0-9]|3[0-2])$", var.home_cidr))
    error_message = "Use a valid restricted home CIDR."
  }
}
