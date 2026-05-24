module.exports = {
  apps: [
    {
      name: "weboffice-demo",
      script: "./dist/app.js",
      env_dev: {
        NODE_ENV: "dev",
      },
      env_test: {
        NODE_ENV: "test",
      },
      env_prod: {
        NODE_ENV: "prod",
      },
    },
  ],
};
