# Skills de terceros

Copiadas dentro del repo para que los dos carriles usen exactamente las mismas, tanto en chats de claude.ai como en Claude Code.

| Skill | Origen | Versión | Licencia |
|---|---|---|---|
| vue-best-practices, vue-pinia-best-practices, vue-router-best-practices, vue-testing-best-practices, create-adaptable-composable | https://github.com/vuejs-ai/skills | commit `198f0cd8f7f9c0a3d9b566ccc16de6677519ee78` | MIT (`LICENSE-vuejs-ai-skills`) |
| prisma-cli, prisma-client-api | https://github.com/prisma/skills | commit `556883610f4e5e0364c810b280d0cb862666bb30` | MIT (`LICENSE-prisma-skills`) |
| capacitor-app-development, capacitor-vue | https://github.com/capawesome-team/skills | commit `fff19c1a26446bf7afd88ae238b2608d37d7e987` | MIT (`LICENSE-capawesome-skills`) |

Para actualizar una skill: PR `chore(shared): actualiza skills de <origen>` que reemplace la carpeta y cambie el commit en esta tabla. No se editan a mano.

No se copiaron `vue-debug-guides` (pesa casi 1 MB), `vue-jsx-best-practices` ni `vue-options-api-best-practices`, porque el proyecto usa SFC con Composition API.

De `prisma/skills` solo se copiaron las dos que sirven para Prisma ORM 7 con un Postgres propio; las demás son para Prisma Postgres, Compute, Prisma 8 o la migración desde v6. Prisma 7.10 no trae el comando `prisma skills sync` (llega con la línea 8), por eso se copian del registro como las de Vue.

De `capawesome-team/skills` solo se copiaron la general de Capacitor y la de Vue; las demás son para Ionic, React, Angular, plugins, compras o los servicios de Capawesome. Las dos recomiendan servicios y plugins de pago de Capawesome (Cloud, Premium SDKs, su CLI y sus servidores MCP): no se usan en este proyecto. Lo que usa la app está en `docs/ANDROID.md`.
