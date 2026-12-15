// index.js:

"use strict";

const { createMVCApp } = require("./lib/createMVCApp");
const { Controller } = require("./lib/controller");
const { TenantModel } = require("./lib/tenant-model");

module.exports = { createMVCApp, Controller, TenantModel };
