# CSCR Research Hub — 外出多设备访问与 GitHub 云端同步部署指南

本工作台现已内置 **三态自动存储引擎**：
1. **本地硬盘直写模式**（在自己电脑运行 `npm.cmd run dev`）：直接读写本地 `data/` 目录下的 `.md` 与 `.json` 文件；
2. **GitHub 云端同步模式**（外出用手机、iPad、学校电脑打开网页）：通过 GitHub REST API 直接拉取并在保存时自动 **Commit 写回你的 GitHub 私有仓库**；
3. **静态只读快照模式**（不填 Token 也能用）：打开网页即可阅读最新构建打包的笔记、术语、公式卡片、使用回转器计算器与 $M=N=4$ 相序工作台。

---

## 第一步：把 `Research Hub` 上传到 GitHub 私有仓库

> **强烈建议建私有仓库（Private）**，保护你的硕士论文笔记与推导草稿不对外公开；同时只上传 `Research Hub` 文件夹，不要把版权 PDF 文献一起传上去。

### 方式 A：使用 GitHub Desktop（Windows 最省心，免命令行）
1. 安装并登录 [GitHub Desktop](https://desktop.github.com/)；
2. 点击 **File → Add Local Repository**，选择 `C:\E盘\Studium\WS 26-27\硕士论文初步\Research Hub`（如提示不是 Git 仓库，点 **Create a repository**）；
3. 填写首次提交信息（如 `Initial commit: Day 1 CSCR Research Hub`）并点 **Commit to main**；
4. 点击顶部 **Publish repository**，勾选 **Keep this code private**，起名如 `cscr-research-hub`，点击发布即可！

### 方式 B：使用 Git 命令行（如已安装 Git for Windows）
```powershell
cd "C:\E盘\Studium\WS 26-27\硕士论文初步\Research Hub"
git init -b main
git add .
git commit -m "Initial commit: Day 1 CSCR Research Hub"
git remote add origin https://github.com/<你的用户名>/cscr-research-hub.git
git push -u origin main
```

---

## 第二步：免费部署成一个专属 HTTPS 网址

### 推荐方式：Vercel（免费原生支持 Private 私有仓库，1 分钟完成）
1. 访问 [vercel.com](https://vercel.com/) 并用你的 GitHub 账号登录；
2. 点击 **Add New → Project**，导入刚刚创建的私有仓库 `cscr-research-hub`；
3. 框架会自动识别为 **Vite**（已内置 `vercel.json`，直接保持默认设置），点击 **Deploy**；
4. 等待 ~30 秒即获得你的专属永久网址，例如：`https://cscr-research-hub.vercel.app`。
   - 以后每次你在外面通过网页保存笔记（触发 GitHub Commit），Vercel 也会在后台自动同步更新静态快照！

*(备选：也可以用 Cloudflare Pages 导入私有仓库，构建命令填 `npm run build`，输出目录填 `dist`；如果仓库是公开的，也可以直接在 GitHub 仓库 Settings → Pages → Source 选 GitHub Actions，使用已内置的 `.github/workflows/deploy-pages.yml` 自动部署。)*

---

## 第三步：在外出设备上连接 GitHub 实现“可读可写”

1. 在手机、iPad 或学校电脑浏览器中打开你的网址（如 `https://cscr-research-hub.vercel.app`）；
2. 点击右上角 **“连接 GitHub 编辑”**（或左侧底部云端状态卡片）；
3. 在 GitHub 网页生成一枚 **最小权限 Fine-Grained Token**（只需做一次，可保存在密码管理器中）：
   - 打开 `GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token`；
   - **Repository access**：选择 **Only select repositories** → 仅勾选 `cscr-research-hub`；
   - **Repository permissions → Contents**：改为 **Read and write**（其余权限全部保持 `No access`）；
   - 复制生成的 `github_pat_...` Token。
4. 在工作台弹窗中填入：
   - **GitHub 仓库**：`<你的用户名>/cscr-research-hub`
   - **分支**：`main`
   - **数据目录前缀**：留空（如果你把整个 `硕士论文初步` 上传了，则填 `Research Hub`）
   - **Token**：粘贴 `github_pat_...`
   - *(如在图书馆/机房公用电脑，勾选 **“仅本次标签页有效 (sessionStorage)”**，关掉标签页自动销毁 Token)*
5. 点击 **“测试连接”** → **“保存并加载数据”**，以后在外面点“保存”就会直接提交 Commit 写回你的 GitHub 仓库！

---

## 日常无缝协同流（家里 ↔ 外面）
- **在外面写完笔记**：网页点击“保存” → 自动 Commit 到 GitHub；
- **回到自己电脑**：打开 GitHub Desktop 点一下 **Pull origin**（或 `git pull`）→ 外面写的笔记自动落回本地 `data/`；
- **在家里写完笔记**：写完后点一下 **Commit + Push** → 在外面打开网页立刻就是最新版。
