# 静态部署与安全配置说明

本说明仅面向 `dist/` 生产静态产物。`浪费统计看板.html` 为离线模拟演示单文件，不用于生产环境。

## 1. 部署产物与缓存策略

`npm run build` 会在 `dist/` 生成：

| 文件 | 用途 | 建议 `Cache-Control` |
| --- | --- | --- |
| `index.html` | 入口页面（自动引用带哈希的资源名） | `no-store` |
| `config.js` | 运行时接口配置（运维可原位修改，无需重建） | `no-store` |
| `app.<hash>.js` / `app.<hash>.css` | 带 10 位内容哈希的前端静态资源 | `public, max-age=31536000, immutable` |
| `THIRD-PARTY-NOTICES.txt` | 第三方开源许可声明 | `public, max-age=86400` |

## 2. 最小安全响应头

若前端与后端 API 同源（推荐通过反向代理挂载到 `/api/waste/v1/`），请至少下发以下响应头：

- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: no-referrer`
- `Content-Security-Policy`:
  ```text
  default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'
  ```

> **说明**：`style-src` 保留 `'unsafe-inline'` 是因为 React 通过内联 `style` 属性动态绘制条形宽度、瀑布图高度及提示框坐标；脚本严格禁用 `'unsafe-inline'` 与 `'unsafe-eval'`（Zod 已启用 `jitless` 模式）。若接口为独立 HTTPS 域名，须将 `connect-src` 精确收窄为目标 API 源地址，不得使用通配符 `https:`，并同步核对网关 CORS 与认证方式（当前客户端默认 `credentials: 'same-origin'`）。

## 3. Nginx 参考配置

```nginx
server {
    listen 443 ssl;
    server_name dashboard.example.internal;

    root /var/www/waste-dashboard/dist;
    index index.html;

    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer" always;
    add_header Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'" always;

    location = /index.html {
        add_header Cache-Control "no-store" always;
        add_header X-Content-Type-Options "nosniff" always;
        add_header Referrer-Policy "no-referrer" always;
        add_header Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'" always;
    }

    location = /config.js {
        add_header Cache-Control "no-store" always;
        add_header X-Content-Type-Options "nosniff" always;
    }

    location ~* ^/app\.[0-9a-f]{10}\.(js|css)$ {
        add_header Cache-Control "public, max-age=31536000, immutable" always;
        add_header X-Content-Type-Options "nosniff" always;
    }

    location /api/waste/v1/ {
        proxy_pass https://waste-api.internal/api/waste/v1/;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_redirect off;
    }
}
```

## 4. IIS `web.config` 参考片段

```xml
<configuration>
  <system.webServer>
    <httpProtocol>
      <customHeaders>
        <add name="X-Content-Type-Options" value="nosniff" />
        <add name="Referrer-Policy" value="no-referrer" />
        <add name="Content-Security-Policy" value="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'" />
      </customHeaders>
    </httpProtocol>
    <location path="index.html">
      <system.webServer>
        <staticContent><clientCache cacheControlMode="DisableCache" /></staticContent>
      </system.webServer>
    </location>
    <location path="config.js">
      <system.webServer>
        <staticContent><clientCache cacheControlMode="DisableCache" /></staticContent>
      </system.webServer>
    </location>
    <staticContent>
      <clientCache cacheControlMode="UseMaxAge" cacheControlMaxAge="365.00:00:00" />
    </staticContent>
  </system.webServer>
</configuration>
```

> 请在 IIS 中确认 `.js` / `.css` / `.txt` 的 MIME 类型和 `utf-8` 字符集；部署于子路径时无需重新构建，但须将 Nginx `location` 与 `config.js` 的 `apiBase` 调整为实际挂载路径。

## 5. 终端、构建与运维注意事项

- **浏览器最低版本**：构建目标为 `Chrome >= 106`、`Edge >= 106`、`Safari >= 16`。上线前须核对车间工控机与看板终端的浏览器版本。
- **内网无外网构建**：生产部署不需要 Node.js 或 `node_modules`，可直接发布 `dist/`；如需在内网 CI 重建，请在内部 npm 仓库缓存 `package-lock.json` 对应依赖（Node.js `>= 22.18.0`），并执行 `npm ci --ignore-scripts && npm run build`。
- **SSO 与故障排查**：接口请求使用 `redirect: 'manual'`，不跟随 `3xx` 跳转；前端已区分 `401`（登录过期/未登录）、`403`（无权限）与 `3xx`（会话跳转），若网关返回 `X-Request-Id`、`X-Trace-Id` 或 `X-Correlation-Id`，错误页会安全展示编号以便运维定位。
- **数据截至时间与时区**：顶栏 `asOf` 固定按 `Asia/Shanghai` 格式化并标注`（北京时间）`；海外厂区部署时需在源码中调整目标时区。
- **长期挂屏**：`/options`（可选年份与检测项）在单个页面会话内只拉取一次。若 24 小时挂屏不刷新，跨年或新增检测项后须刷新页面。
- **品牌资产合规**：当前顶栏标识为演示占位，上线前请替换为厂方正式授权的 Logo 文件。
