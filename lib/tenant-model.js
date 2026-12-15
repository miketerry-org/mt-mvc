// tenant-model.js:

"use strict";

const mongoose = require("mongoose");

const TenantSchema = new mongoose.Schema(
  {
    // Six-digit unique tenant identifier.

    tenant_id: {
      type: String,
      required: true,
      unique: true,
      immutable: true,
      match: /^\d{6}$/,
    },

    // Coach or business name.

    name: {
      type: String,
      required: true,
      trim: true,
    },

    // Tenant account status.

    status: {
      type: String,
      required: true,
      default: "active",
      enum: ["active", "inactive", "suspended", "pending"],
    },

    // Platform subdomain and verified custom domains.

    domains: {
      type: [String],
      required: true,
      default: function () {
        return [`${this.tenant_id}.${process.env.MVC_TENANT_BASE_DOMAIN}`];
      },
      validate: {
        validator: function (domains) {
          return (
            domains.length > 0 &&
            domains.every(
              (domain) =>
                typeof domain === "string" &&
                domain.length > 0 &&
                domain === domain.toLowerCase()
            ) &&
            new Set(domains).size === domains.length
          );
        },
        message: "Tenant domains must be unique, lowercase, and nonempty.",
      },
    },

    // Tenant creation and modification dates.

    created_at: {
      type: Date,
      default: Date.now,
      immutable: true,
    },

    updated_at: {
      type: Date,
      default: Date.now,
    },
  },
  {
    collection: "tenants",
    versionKey: false,
  }
);

// Unique tenant ID index.

TenantSchema.index({ tenant_id: 1 }, { unique: true });

// Unique domain index.

TenantSchema.index({ domains: 1 }, { unique: true });

// Automatically update updated_at.

TenantSchema.pre("save", function (next) {
  this.updated_at = new Date();
  next();
});

// Export TenantModel.

const TenantModel =
  mongoose.models.TenantModel ||
  mongoose.model("TenantModel", TenantSchema, "tenants");

module.exports = { TenantModel };
