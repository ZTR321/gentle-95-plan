# 好好吃饭 · 轻盈 95 计划（162cm / 100斤 → 95斤）

一款零依赖、纯静态、手机端优先的健康小基数减脂陪伴网站，专为不想靠“节食挨饿”伤身体的女生定制。

## 个性化修改（10 秒改好称呼和寄语）

打开 `src/data/plan-data.js`，修改顶部 `HERO_NOTE` 里的称呼、暖心小纸条和署名即可：
- `greeting`：顶部小标签（例如改成她的昵称）
- `letter`：给她的暖心寄语
- `signature`：落款署名

## 免费部署且中国大陆直连打开（免 VPN）

本项目是纯静态文件（无需构建、无需后端），直接上传整个项目目录（或仅上传 `index.html`、`styles.css`、`favicon.svg`、`src/`）即可上线：

### 推荐方案 1：腾讯云 EdgeOne Pages（首选 · 免费 · 免备案 · 国内直连秒开）
1. 打开 [EdgeOne Pages](https://edgeone.ai/products/pages) 并登录（支持 GitHub / 邮箱登录）。
2. 新建项目，选择 **Direct Upload（拖拽上传文件夹）** 或绑定 GitHub 仓库自动部署。
3. 直接把本目录拖进去，几十秒生成免费 HTTPS 访问链接，微信和手机浏览器均可直接打开。

### 推荐方案 2：阿里云 ESA Pages
- 同样支持 GitHub 仓库部署与免费套餐，国内节点访问速度极快（注意国内站绑定自定义域名通常需 ICP 备案，国际站免备案）。

### 备用方案 3：Netlify
```bash
npx --yes netlify-cli deploy --prod --dir=.
```
- 适合已有 Netlify 账号快速上线；部分移动网络下速度略逊于 EdgeOne Pages，可作为备用链接。

## 本地预览与校验

```bash
npm run check
python3 -m http.server 4173
```
访问 `http://127.0.0.1:4173` 即可预览。
