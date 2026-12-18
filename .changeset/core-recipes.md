---
'@walkeros/core': patch
---

Recipes ship with `@walkeros/core` in `recipes/<id>/`: each is one task as a
complete flow file with its proof as step examples on its steps, beside a
`recipe.json` that says when to use it, which roles your flow must fill and
which parts it adds. The first three write your tracking plan as a contract,
send purchases with their items to GA4, and keep broken events away from vendors
while your warehouse still stores them. The `recipes` export of
`@walkeros/core/dev` holds them typed, and `resolvePointer`, which reads a value
at a JSON Pointer, moves there from `@walkeros/cli/examples`.
