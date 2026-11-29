# Share Droppage Jenkins Static Release

## Objective

Share Build and publish the landing page as an nginx static mirror without remote control of mobile phones `/remote` Mirrors or Defense shared. Jenkins Job, pass. `PIXCODE_ENV=test|production` Select what is injected into the build PixCode API/OAuth endpoint; Page Entry As `/cn/share`(Chinese) or `/share`(English).

## Release links

```text
Jenkins checkout z-code
  -> pnpm / Dockerfile.web-share
  -> Vite build:web-share (base=/cn/share/)
  -> nginx static image
  -> Docker registry push
  -> kubectl set image share Deployment
  -> rollout status
```

Jenkins, no. API Token or Docker password into Docker ARG, mirror label, build context or log. Share Build Only Install `@pixcode/web-share` (b) Light reliance and the use of warehouse lock files to ensure replicability; Filter installation will not complete Web/Remote It's... CUA You don't need to rely on it to be closed. CUA Git token. Run-time mirrors only have nginx and static products.material-icons From `packages/web/public` Copy that together.

## Jenkins Configuration

`Jenkinsfile.web-share` Use the Kubernetes Pod template for existing remote Job `default`, request this template to include `buildkit` and `kubectl` Containers. Pipeline default configuration for statusing:

- registry:`openwebui-hk-registry-vpc.cn-hongkong.cr.aliyuncs.com/glm-chat`
- Mirror:`staging-pixcode-conversation-share`
- Deployment and packagings:`staging-pixcode-conversation-share`
- namespace/context:`pixcode` / `openwebui`
- `PIXCODE_ENV=test`, build endpoint `https://pixcode.uthakkan.in`

Switch by Pipeline Parameter `production`and overwhelms mirror names, Deployment names and container names. Git Remote Pipeline. Share I don't need it. CUA credential. Share exclusive mirrors and Deproyment names need to be confirmed by the infrastructure maintainer.

Jenkins needs to enable Pipeline script from SCMand set the script path as `Jenkinsfile.web-share`. Pipeline will be light cloned. `BRANCH_TO_BUILD`Here. `<clean-branch>-<commit sha forward 8 Bit>` Generate inflexible tag, build and send with BuildKit `Dockerfile.web-share`and then execute:

```text
kubectl set image deployment/<DEPLOYMENT_NAME>
  <CONTAINER_NAME>=<REGISTRY>/<IMAGE_NAME>:<tag> -n pixcode --context openwebui
kubectl rollout status deployment/<DEPLOYMENT_NAME> -n pixcode --context openwebui --timeout=4m
```

## Path to acceptance

After the mirror is activated, it must satisfy:

- `/cn/share`,`/cn/share/callback`,`/share`,`/share/callback` returns 200;
- `/cn/share/` Redirect to `/cn/share`,`/share/` Redirect to `/share`;
- Both entrances are accessible. SPA, mock fixure and resources; Default use of build product `/cn/share/assets/` Prefixes;
- `/remote/v4` Not provided by sshare mirrors.

The complete smoke test of the local build and nginx route is still available `scripts/test-web-share-build.sh`; It just needs Docker. No. CUA Git evidence.
