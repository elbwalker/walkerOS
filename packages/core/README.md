<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# @walkeros/core

Platform-agnostic types and utilities used across all walkerOS environments,
providing standardized building blocks for data manipulation, validation, and
mapping.

[Documentation](https://www.walkeros.io/docs/core) &bull;
[NPM Package](https://www.npmjs.com/package/@walkeros/core) &bull;
[Source Code](https://github.com/elbwalker/walkerOS/tree/main/packages/core)

## Installation

```bash
npm install @walkeros/core
```

## Quick start

Import the types and utilities you need directly:

```ts
import { assign, anonymizeIP, getMappingValue } from '@walkeros/core';
```

## Recipes

Each folder in [recipes/](./recipes/) is one task as a complete flow: its
`flow.json` validates strictly on its own and carries its proof as step examples
where it has steps: complete events in, and the returned event or the vendor
call out; its `recipe.json` says when to use it, when to skip it, which roles
your flow must fill (`needs`, each with the recipe or package that defines it)
and which parts it adds (`parts`, each a pointer into `flow.json`, with `chain`
telling you whether it goes first or last in a chain that already has entries).
To apply one, find the step in your flow that plays each role, merge each part
where it points, and check the result with
`walkeros validate flow.json --strict`. The `recipes` export of
`@walkeros/core/dev` holds the same files typed, and every example in them is
simulated through its flow on each change to walkerOS. The docs show each one at
https://www.walkeros.io/docs/recipes/.

## Documentation

Full configuration, mapping, and examples live in the docs:
**https://www.walkeros.io/docs/core**

## Contribute

Feel free to contribute by submitting an
[issue](https://github.com/elbwalker/walkerOS/issues), starting a
[discussion](https://github.com/elbwalker/walkerOS/discussions), or getting in
[contact](https://calendly.com/elb-alexander/30min).

## License

MIT
