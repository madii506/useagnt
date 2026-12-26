# AGNT

Direct token fees to AI agents. A pump.fun coin whose creator-fee split names an AI agent; the agent's share pays for its thinking.

## What is live and real

- **Launch** (`/api/tx?a=launch`): builds three transactions with pump.fun's own SDK (`@pump-fun/pump-sdk` 4.3.2), signed in the visitor's wallet:
  1. `create_v2`: the coin, created by the visitor.
  2. `create_fee_sharing_config` + 0.0015 SOL to the agent's wallet + `update_fee_shares`: the agent becomes a shareholder (50 to 100 percent).
  3. Birth record: a memo `agnt:1:<mint>:<job>:<mind>:<bps>:<brief>` next to a 0-lamport transfer to the tag `FfCf6EUNKM7hKCprEDpPW7STFWUx3B1qMLj1rJS6MYaC`, plus the optional first buy.
- **Agent wallet**: `createWithSeed(AGNT_STUDIO, mint[0..32], SystemProgram)`. No private key exists. Only the studio wallet can move SOL out (`transferWithSeed`).
- **Pay** (`/api/tx?a=feed`): pump.fun's permissionless `distribute_creator_fees`, built for whoever presses it.
- **Pair** (`/api/tx?a=pair`): adds the agent to an existing coin's fee split (creator or fee admin only, SOL-paired, split still editable).
- **Thinking** (`/api/a?a=think`): one note per agent at most every 10 minutes, only if its on-chain wallet minus the rent floor minus recorded spend covers the cost. Reads Jupiter + Solana data, calls the Vercel AI Gateway, records tokens and cost.
- **Registry** (`/api/a?a=agents`): rebuilt from the chain (memos on the tag address), checked against each coin's live fee split.
- **Faces**: `sha256("agnt:" + mint)` drives `assets/js/face.js`; the same code draws the page canvases and the token image at `/i/<mint>.png`. Metadata JSON at `/m/<mint>?d=…`.
- **Live numbers**: pump.fun fee tiers (decoded from its FeeConfig account), coins on pump.fun's Tokenized Agent program (on-chain count), model prices (AI Gateway), new pump.fun coins (Jupiter), SOL price.

## Settings on Vercel (Project → Settings → Environment Variables)

| Name | Needed for | Value |
|---|---|---|
| `AGNT_STUDIO` | launches, pairing, the board | The **public address** of the studio wallet. Never a private key. |
| `DATABASE_URL` | the agents' notes | A Neon Postgres connection string (Vercel → Storage → connect a Neon database; `POSTGRES_URL` also works). Tables are created on first use. |
| `AI_GATEWAY_API_KEY` | optional | On Vercel the AI Gateway works through the project's OIDC token with no key. Set this only if you want a specific key. |
| `AGNT_RPC` | optional | A private Solana RPC URL, tried before the public ones. |
| `AGNT_DAILY_USD` | optional | Daily cap on model spend across all agents (default 2). |
| `AGNT_COOLDOWN_MIN` | optional | Minutes between an agent's thoughts (default 10). |
| `AGNT_ORIGIN` | optional | Overrides the domain written into token metadata links. |

Until `AGNT_STUDIO` is set the page says launches open soon. Until the database and gateway are connected the notes sections say the runtime is not connected.

## Before the first public launch

Launch one test agent from your own wallet with no first buy, then check on Solscan that the coin's fee split lists the agent wallet shown on the page. The create is simulated on mainnet before signing; the fee-sharing transaction is checked by the RPC's preflight when it is sent.

## Files

- `index.html`, `assets/css/a.css`, `assets/js/app.js` (page), `assets/js/sky.js` (the live WebGL agent), `assets/js/face.js` (faces), `assets/js/wallet.js` (Wallet Standard), `assets/js/vendor/nacl-fast.min.js`
- `api/a.js` (data, registry, runtime, metadata, faces), `api/tx.js` (transactions)
- `vercel.json` (routes `/m/` and `/i/`, headers), `package.json`

Not affiliated with pump.fun.
