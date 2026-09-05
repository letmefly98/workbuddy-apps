'use strict';

/**
 * 投资资金动态 —— 静态托管（仅供本地预览）
 *
 * 数据已迁移到 Supabase（前端直连），本服务只负责托管静态资源。
 * 生产环境部署到 workbuddy.link（由 WorkBuddy 内触发），
 * 本文件只是本地开发时的预览服务器，不参与线上部署。
 *
 * 本地预览：node server.js → http://localhost:3000
 * 监听要求：process.env.PORT，绑定 0.0.0.0。
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

// 静态托管中不对外暴露的文件
const BLOCKED = new Set(['data.json', 'server.js', 'package.json', 'supabase-setup.sql']);

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/index.html';

    const filePath = path.join(ROOT, path.normalize(pathname));
    if (!filePath.startsWith(ROOT + path.sep) && filePath !== path.join(ROOT, 'index.html')) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Forbidden');
    }
    const base = path.basename(filePath);
    if (BLOCKED.has(base) || base.endsWith('.tmp') || base.endsWith('.sql')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME[ext];
    if (!mime) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }
    fs.readFile(filePath, (err, buf) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not Found');
      }
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-cache' });
      res.end(buf);
    });
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Server Error');
  }
});

server.listen(PORT, HOST, () => {
  console.log('投资资金动态（静态托管）已启动: http://' + HOST + ':' + PORT);
});
