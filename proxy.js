// fm-proxy.js
const express = require("express");
const morgan = require("morgan");
const { createProxyMiddleware } = require("http-proxy-middleware");

const app = express();
app.use(morgan("dev"));

// cible distante (ton FMS)
const FM_TARGET = "https://fms2024.reims.t2l.fr";

// page d’info
app.get("/", (_req, res) => {
  res.type("text/plain").send(`FM proxy OK -> ${FM_TARGET}`);
});

// on garde /fmi dans l’URL appelante, on réécrit côté cible
app.use("/fmi", createProxyMiddleware({
  target: `${FM_TARGET}/fmi`,
  changeOrigin: true,
  secure: false,                  // tolère TLS “strict” en dev
  xfwd: true,
  headers: { Host: "fms2024.reims.t2l.fr" },
  pathRewrite: { "^/fmi": "" },   // /fmi/data/... -> /data/...
  logLevel: "warn",
}));

const PORT = 3001;
app.listen(PORT, () => console.log(`FM proxy on http://localhost:${PORT}`));
