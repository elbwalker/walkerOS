import { SERVER_INSTRUCTIONS } from '../instructions.js';

describe('local server instructions', () => {
  it('name the hosted server and where to use it', () => {
    expect(SERVER_INSTRUCTIONS).toContain('https://app.walkeros.io/api/mcp');
    expect(SERVER_INSTRUCTIONS).toContain('## Two walkerOS MCP servers');
  });

  it('send a common task to a recipe, its needs matched by role', () => {
    expect(SERVER_INSTRUCTIONS).toContain(
      '`https://www.walkeros.io/docs/recipes/`',
    );
    expect(SERVER_INSTRUCTIONS).toContain(
      '`https://www.walkeros.io/docs/recipes/<id>.md`',
    );
    expect(SERVER_INSTRUCTIONS).toContain('Each need is a role');
    expect(SERVER_INSTRUCTIONS).toContain('chain placement');
  });

  it.each([
    'auth(',
    'project_manage',
    'deploy_manage',
    'secret_manage',
    'hub_manage',
    'frame_manage',
    'flow_manage',
    'config_url',
    'diagnostics',
  ])('teach no tool this server lacks: %s', (name) => {
    expect(SERVER_INSTRUCTIONS).not.toContain(name);
  });

  it('hold no em dash', () => {
    expect(SERVER_INSTRUCTIONS).not.toContain(String.fromCharCode(0x2014));
  });
});
