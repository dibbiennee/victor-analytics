# Victor Analytics — installer

Installer **generico, zero-dipendenze** dello snippet di tracking Victor Analytics
(endpoint: `https://victoranalytics-live.vercel.app`).

## Uso (da qualsiasi progetto)

```bash
npx github:dibbiennee/victor-analytics
```

Rileva da solo **HTML statico** o **Next.js**, ricava il `data-site` dal nome del progetto
e inietta lo snippet nel punto giusto. È **idempotente** (non duplica) e **non deploya**:
controlli `git diff` e committi/deployi tu.

Opzioni: `--site NOME`, `--conversion grazie.html`, `--files a.html,b.html`, `--all`, `--dry-run`.

Guida completa: vedi [`INTEGRAZIONE.md`](./INTEGRAZIONE.md).
