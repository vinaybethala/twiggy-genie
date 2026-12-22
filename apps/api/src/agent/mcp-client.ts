import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpToolCallOutcome {
  isError: boolean;
  data: Record<string, unknown>;
}

export interface McpSessionClient {
  listTools(): Promise<McpToolDefinition[]>;
  callTool(name: string, args: Record<string, unknown>): Promise<McpToolCallOutcome>;
  close(): Promise<void>;
}

export async function connectMcpClient(params: {
  mcpUrl: string;
  bearerToken: string;
}): Promise<McpSessionClient> {
  const transport = new StreamableHTTPClientTransport(new URL(params.mcpUrl), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${params.bearerToken}`,
      },
    },
  });

  const client = new Client({
    name: 'twiggy-genie-web-agent',
    version: '0.4.0',
  });

  await client.connect(transport);

  return {
    async listTools(): Promise<McpToolDefinition[]> {
      const listed = await client.listTools();
      return listed.tools.map((t) => ({
        name: t.name,
        description: t.description ?? '',
        inputSchema: t.inputSchema as Record<string, unknown>,
      }));
    },

    async callTool(name: string, args: Record<string, unknown>): Promise<McpToolCallOutcome> {
      const raw = (await client.callTool({ name, arguments: args })) as {
        isError?: boolean;
        structuredContent?: Record<string, unknown>;
        content?: Array<{ type?: string; text?: string }>;
      };

      let data: Record<string, unknown> = {};
      if (raw.structuredContent && typeof raw.structuredContent === 'object') {
        data = raw.structuredContent;
      } else {
        const text = raw.content?.[0]?.text;
        if (typeof text === 'string') {
          try {
            data = JSON.parse(text) as Record<string, unknown>;
          } catch {
            data = { text };
          }
        }
      }

      return {
        isError: Boolean(raw.isError),
        data,
      };
    },

    async close(): Promise<void> {
      await transport.close().catch(() => {});
    },
  };
}
