# Pluggy investments (actual-financas custom)

Synthetic external account id: `pluggy-inv:{investmentId}`.

One Actual account per Pluggy position (stock, fund, CDB…), **off-budget**.
Balance = the position's current value, kept equal to the aggregator by a daily
"Ajuste de valorização" transaction (see `loot-core/src/custom`). See
`specs/006-sincronizar-investimentos-pluggy/data-model.md`.
