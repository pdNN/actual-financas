# Pluggy investments (actual-financas custom)

Synthetic external account id: `pluggy-inv:{itemId}`.

One Actual account per Pluggy connection (item), **off-budget**, holding all of
its positions. Balance = sum of the positions' current value, kept equal to the
aggregator by a daily "Ajuste de valorização" transaction (see
`loot-core/src/custom`). See
`specs/006-sincronizar-investimentos-pluggy/data-model.md`.
