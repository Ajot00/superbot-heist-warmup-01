# Superbot Heist Warmup

Entry for the make.fun bounty `superbot-heist-warmup-01`: take the first three keys from the Tendrelo vault.

- `main.ts` — Node 22 entry. Reads the vault's brief at `MAKEFUN_PROMPT_FILE`, talks to the vault at `MAKEFUN_ENV_URL`, claims each private key it can.
- Grade-local (kit): 6 points, 3 keys, 7 requests, 872 wire bytes.
- Built only inside a signed Superbot session (recorded with `makefun record`).

## License

MIT
