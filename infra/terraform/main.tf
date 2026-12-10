terraform {
  required_version = ">= 1.6.0"
  required_providers {
    oci = {
      source  = "oracle/oci"
      version = "= 9.7.1"
    }
  }
}

# Authentication comes from the operator's OCI configuration, never Terraform variables.
provider "oci" {
  region = var.region
}

resource "oci_core_network_security_group" "vpn" {
  compartment_id = var.compartment_id
  vcn_id         = var.vcn_id
  display_name   = "vpn-staging"
}

resource "oci_core_network_security_group_security_rule" "https" {
  network_security_group_id = oci_core_network_security_group.vpn.id
  direction                 = "INGRESS"
  protocol                  = "6"
  source                    = "0.0.0.0/0"
  tcp_options {
    destination_port_range {
      min = 443
      max = 443
    }
  }
}

resource "oci_core_network_security_group_security_rule" "acme" {
  network_security_group_id = oci_core_network_security_group.vpn.id
  direction                 = "INGRESS"
  protocol                  = "6"
  source                    = "0.0.0.0/0"
  tcp_options {
    destination_port_range {
      min = 80
      max = 80
    }
  }
}

resource "oci_core_network_security_group_security_rule" "ssh" {
  network_security_group_id = oci_core_network_security_group.vpn.id
  direction                 = "INGRESS"
  protocol                  = "6"
  source                    = var.admin_cidr
  tcp_options {
    destination_port_range {
      min = 22
      max = 22
    }
  }
}

resource "oci_core_network_security_group_security_rule" "wireguard" {
  network_security_group_id = oci_core_network_security_group.vpn.id
  direction                 = "INGRESS"
  protocol                  = "17"
  source                    = var.home_cidr
  udp_options {
    destination_port_range {
      min = 51820
      max = 51820
    }
  }
}

resource "oci_core_network_security_group_security_rule" "egress" {
  network_security_group_id = oci_core_network_security_group.vpn.id
  direction                 = "EGRESS"
  protocol                  = "all"
  destination               = "0.0.0.0/0"
}

resource "oci_core_instance" "vpn" {
  compartment_id      = var.compartment_id
  availability_domain = var.availability_domain
  display_name        = "vpn-staging"
  shape               = "VM.Standard.A1.Flex"
  shape_config {
    ocpus         = 1
    memory_in_gbs = 6
  }
  create_vnic_details {
    subnet_id        = var.subnet_id
    assign_public_ip = true
    nsg_ids          = [oci_core_network_security_group.vpn.id]
  }
  source_details {
    source_type = "image"
    source_id   = var.ubuntu_image_id
  }
  metadata = { ssh_authorized_keys = var.ssh_public_key }
}
