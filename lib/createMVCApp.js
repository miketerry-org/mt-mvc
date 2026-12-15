// createMVCApp.js:

"use strict";

const path = require("path");
const { engine } = require("express-handlebars");
const { createApp: createExpressApp } = require("mt-express");

/**
 * Reads a string environment variable.
 */
function envString(name, defaultValue = "") {
  const value = process.env[name];

  return value === undefined ? defaultValue : value.trim();
}

/**
 * Reads a boolean environment variable.
 */
function envBoolean(name, defaultValue) {
  const value = process.env[name];

  if (value === undefined || value === "") {
    return defaultValue;
  }

  switch (value.toLowerCase()) {
    case "true":
    case "1":
    case "yes":
    case "on":
      return true;

    case "false":
    case "0":
    case "no":
    case "off":
      return false;

    default:
      throw new Error(`Invalid boolean value for ${name}: ${value}`);
  }
}

/**
 * Normalizes a hostname.
 */
function normalizeDomain(domain) {
  return String(domain || "")
    .trim()
    .toLowerCase()
    .replace(/\.$/, "");
}

/**
 * Joins a controller base path with a route suffix.
 */
function joinRoutePath(basePath, suffix = "") {
  const base = basePath === "/" ? "" : basePath.replace(/\/+$/, "");

  return `${base}${suffix || "/"}`;
}

/**
 * Registers a controller's RESTful handlers.
 *
 * @param {Express.Application} app
 * @param {Function} ControllerClass
 */
function registerController(app, ControllerClass) {
  if (typeof ControllerClass !== "function") {
    throw new TypeError("Controller must be a class.");
  }

  // Create the controller instance.

  const controller = new ControllerClass();

  if (typeof controller.path !== "function") {
    throw new TypeError("Controller must implement path().");
  }

  const basePath = controller.path();

  if (typeof basePath !== "string" || !basePath.startsWith("/")) {
    throw new TypeError(
      "Controller path() must return an absolute route path."
    );
  }

  // Define controller routes.

  const routes = [
    ["get", "/new", "new"],
    ["get", "/:id/edit", "edit"],
    ["get", "/", "index"],
    ["post", "/", "create"],
    ["get", "/:id", "show"],
    ["put", "/:id", "update"],
    ["delete", "/:id", "destroy"],
  ];

  // Register controller handlers.

  for (const [method, suffix, handler] of routes) {
    if (typeof controller[handler] !== "function") {
      throw new TypeError(`Controller is missing the ${handler}() handler.`);
    }

    app[method](joinRoutePath(basePath, suffix), controller[handler]);
  }
}

/**
 * Reads multi-tenant configuration.
 */
function getTenantConfig() {
  const baseDomain = normalizeDomain(envString("MVC_TENANT_BASE_DOMAIN"));

  if (!baseDomain) {
    throw new Error("MVC_TENANT_BASE_DOMAIN must be configured.");
  }

  if (
    baseDomain.includes("/") ||
    baseDomain.includes(":") ||
    baseDomain.includes(" ")
  ) {
    throw new Error("MVC_TENANT_BASE_DOMAIN must contain a hostname only.");
  }

  const configuredMainDomains = envString("MVC_MAIN_DOMAINS");

  const mainDomains = configuredMainDomains
    ? configuredMainDomains.split(",").map(normalizeDomain)
    : [baseDomain, `www.${baseDomain}`];

  if (mainDomains.some((domain) => !domain)) {
    throw new Error("MVC_MAIN_DOMAINS contains an empty domain.");
  }

  return {
    baseDomain,

    mainDomains: new Set(mainDomains),

    collection: envString("MVC_TENANT_COLLECTION", "tenants"),

    idField: envString("MVC_TENANT_ID_FIELD", "tenant_id"),

    domainsField: envString("MVC_TENANT_DOMAINS_FIELD", "domains"),

    statusField: envString("MVC_TENANT_STATUS_FIELD", "status"),

    activeStatus: envString("MVC_TENANT_ACTIVE_STATUS", "active"),
  };
}

/**
 * Creates the built-in tenant resolution middleware.
 *
 * @param {Object} database MongoDB database instance.
 * @param {Object} config Tenant configuration.
 * @returns {Function} Express middleware.
 */
function createTenantMiddleware(database, config) {
  const tenants = database.collection(config.collection);

  const subdomainPattern = new RegExp(
    `^(\\d{6})\\.${config.baseDomain.replace(/\./g, "\\.")}$`
  );

  return async function tenantMiddleware(req, res, next) {
    try {
      // Initialize tenant property.

      req.tenant = null;

      // Resolve request hostname.

      const hostname = normalizeDomain(req.hostname);

      if (!hostname) {
        return res.status(400).send("Invalid hostname.");
      }

      // Main application domains do not belong to tenants.

      if (config.mainDomains.has(hostname)) {
        return next();
      }

      let tenant = null;

      // Check for a six-digit platform subdomain.

      const match = hostname.match(subdomainPattern);

      if (match) {
        tenant = await tenants.findOne({
          [config.idField]: match[1],
        });
      } else {
        // Look up a custom domain.

        tenant = await tenants.findOne({
          [config.domainsField]: hostname,
        });
      }

      // Reject unknown tenants.

      if (!tenant) {
        return res.status(404).send("Tenant not found.");
      }

      // Reject inactive tenants.

      if (tenant[config.statusField] !== config.activeStatus) {
        return res.status(403).send("Tenant is not active.");
      }

      // Attach tenant to request.

      req.tenant = tenant;

      return next();
    } catch (error) {
      return next(error);
    }
  };
}

/**
 * Creates and initializes an MVC application.
 *
 * @param {Function[]} middlewares
 * @param {Function[]} controllers
 * @returns {Promise<Express.Application>}
 */
async function createMVCApp(middlewares = [], controllers = []) {
  // Validate arguments.

  if (!Array.isArray(middlewares)) {
    throw new TypeError("Middlewares must be an array.");
  }

  if (!Array.isArray(controllers)) {
    throw new TypeError("Controllers must be an array.");
  }

  // MVC configuration.

  const viewsDirectory = envString("MVC_VIEWS_DIRECTORY", "views");

  const layoutsDirectory = envString("MVC_LAYOUTS_DIRECTORY", "layouts");

  const partialsDirectory = envString("MVC_PARTIALS_DIRECTORY", "partials");

  const defaultLayout = envString("MVC_DEFAULT_LAYOUT", "main");

  const viewExtension = envString("MVC_VIEW_EXTENSION", "hbs");

  const layoutsEnabled = envBoolean("MVC_LAYOUTS_ENABLED", true);

  // Multi-tenant configuration.

  const tenantConfig = getTenantConfig();

  // MongoDB configuration.

  const databaseName = envString("mongodb_database");

  if (!databaseName) {
    throw new Error("mongodb_database must be configured.");
  }

  // Resolve application directories.

  const viewsPath = path.resolve(process.cwd(), viewsDirectory);

  const layoutsPath = path.resolve(viewsPath, layoutsDirectory);

  const partialsPath = path.resolve(viewsPath, partialsDirectory);

  // Preserve original mt-express route callback.

  const originalConfigureRoutes = createExpressApp.configureRoutes;

  // Configure MVC application.

  createExpressApp.configureRoutes = async (app) => {
    // Configure Handlebars.

    app.engine(
      viewExtension,
      engine({
        defaultLayout: layoutsEnabled ? defaultLayout : false,

        layoutsDir: layoutsPath,

        partialsDir: partialsPath,

        extname: `.${viewExtension}`,

        helpers: {},
      })
    );

    app.set("views", viewsPath);

    app.set("view engine", viewExtension);

    // Expose MVC configuration through app.locals.

    app.locals.viewsDirectory = viewsPath;

    app.locals.layoutsDirectory = layoutsPath;

    app.locals.partialsDirectory = partialsPath;

    app.locals.year = new Date().getFullYear();

    // Initialize MongoDB tenant resolution.

    if (!app.connection || typeof app.connection.db !== "function") {
      throw new Error(
        "MongoDB connection is not available on the Express application."
      );
    }

    const database = app.connection.db(databaseName);

    // Register built-in tenant middleware.

    app.use(createTenantMiddleware(database, tenantConfig));

    // Register application middleware.

    for (const middleware of middlewares) {
      if (typeof middleware !== "function") {
        throw new TypeError("Middleware must be a function.");
      }

      app.use(middleware);
    }

    // Register application controllers.

    for (const ControllerClass of controllers) {
      registerController(app, ControllerClass);
    }

    // Execute original mt-express route callback.

    if (typeof originalConfigureRoutes === "function") {
      await originalConfigureRoutes(app);
    }
  };

  try {
    // Initialize underlying Express application.

    const app = await createExpressApp();

    return app;
  } finally {
    // Restore original mt-express callback.

    createExpressApp.configureRoutes = originalConfigureRoutes;
  }
}

module.exports = {
  createMVCApp,
  registerController,
  createTenantMiddleware,
};
