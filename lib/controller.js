// controller.js

"use strict";

class Controller {
  constructor() {
    this.index = this.index.bind(this);
    this.new = this.new.bind(this);
    this.show = this.show.bind(this);
    this.create = this.create.bind(this);
    this.edit = this.edit.bind(this);
    this.update = this.update.bind(this);
    this.destroy = this.destroy.bind(this);
  }

  path() {
    return "/";
  }

  index(req, res) {}

  new(req, res) {}

  show(req, res) {}

  create(req, res) {}

  edit(req, res) {}

  update(req, res) {}

  destroy(req, res) {}
}

module.exports = { Controller };
