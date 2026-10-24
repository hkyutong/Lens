import { SseStream } from '@nestjs/core/router/sse-stream';

declare const describe: any, it: any, expect: any;

function encode(message: Record<string, unknown>): Promise<string> {
  return new Promise((resolve, reject) => {
    const stream = new SseStream();
    const chunks: string[] = [];
    stream.on('data', chunk => chunks.push(chunk.toString()));
    stream.on('error', reject);
    stream.on('end', () => resolve(chunks.join('')));
    stream.end(message);
  });
}

describe('Nest SSE wire security', () => {
  const attacks = ['type', 'id', 'retry'].flatMap(field =>
    ['\r', '\n', '\r\n'].map(delimiter => ({ field, delimiter })),
  );

  it.each(attacks)('prevents protocol injection through $field with $delimiter', async ({ field, delimiter }) => {
    const output = await encode({
      type: 'report',
      id: '7',
      retry: 1000,
      data: 'trusted content',
      [field]: `safe${delimiter}${delimiter}event: forged${delimiter}data: injected`,
    });
    const lines = output.split(/\r\n|\r|\n/);

    expect(lines.filter(line => line.startsWith('event: '))).toHaveLength(1);
    expect(lines.filter(line => line.startsWith('id: '))).toHaveLength(1);
    expect(lines.filter(line => line.startsWith('retry: '))).toHaveLength(1);
    expect(lines.filter(line => line.startsWith('data: '))).toEqual(['data: trusted content']);
    expect(lines.filter(line => line === '')).toHaveLength(2);
    expect(output).not.toContain('\r');
  });

  it('preserves valid event metadata and multiline data', async () => {
    await expect(encode({ type: 'report', id: '7', retry: 1000, data: 'first\nsecond' }))
      .resolves.toBe('event: report\nid: 7\nretry: 1000\ndata: first\ndata: second\n\n');
  });

  it('preserves structured data and generated event identifiers', async () => {
    const stream = new SseStream();
    const chunks: string[] = [];
    stream.on('data', chunk => chunks.push(chunk.toString()));
    await new Promise<void>((resolve, reject) => {
      stream.on('error', reject);
      stream.writeMessage({ data: { result: 'synthetic' } }, error => error ? reject(error) : resolve());
    });
    stream.end();

    expect(chunks.join('')).toBe('id: 1\ndata: {"result":"synthetic"}\n\n');
  });
});
