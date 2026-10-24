import 'reflect-metadata';
import {
  CanActivate, Controller, Get, INestApplication, Module, Next, Post, Req, Res,
  UnauthorizedException, UseGuards,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { request } from 'http';
import { configureApiPrefix } from './api-prefix';

declare const describe: any, it: any, expect: any, beforeAll: any, afterAll: any;

class DenyAnonymous implements CanActivate {
  canActivate(): never {
    throw new UnauthorizedException();
  }
}

@Controller()
class ApiProbe {
  @Get(['config/queryFront', 'models/list'])
  read() { return { kind: 'api' }; }

  @Get('group/query')
  @UseGuards(DenyAnonymous)
  protectedRead() { return { kind: 'private' }; }

  @Post('group/create')
  write() { return { kind: 'created' }; }
}

@Controller()
class SpaProbe {
  @Get('*')
  read(@Req() req: any, @Res() res: any, @Next() next: () => void) {
    if (req.path.startsWith('/api')) return next();
    return res.type('html').send('<main>synthetic-spa</main>');
  }
}

@Module({ controllers: [ApiProbe, SpaProbe] })
class ProbeModule {}

describe('application API prefix and SPA boundary', () => {
  let app: INestApplication;
  let port: number;

  beforeAll(async () => {
    app = await NestFactory.create(ProbeModule, { logger: false });
    configureApiPrefix(app);
    await app.listen(0, '127.0.0.1');
    port = app.getHttpServer().address().port;
  });

  afterAll(async () => { if (app) await app.close(); });

  function call(path: string, method = 'GET'): Promise<{ status: number; body: string }> {
    return new Promise((resolve, reject) => {
      const req = request({ hostname: '127.0.0.1', port, path, method }, res => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', chunk => { body += chunk; });
        res.on('end', () => resolve({ status: res.statusCode!, body }));
      });
      req.on('error', reject);
      req.end();
    });
  }

  it.each(['/api/config/queryFront', '/api/models/list'])(
    'keeps GET %s under the API prefix', async (path: string) => {
      expect(await call(path)).toEqual({ status: 200, body: '{"kind":"api"}' });
    },
  );

  it('preserves authorization on prefixed GET routes', async () => {
    expect((await call('/api/group/query')).status).toBe(401);
  });

  it('preserves POST routes under the same prefix', async () => {
    expect(await call('/api/group/create', 'POST'))
      .toEqual({ status: 201, body: '{"kind":"created"}' });
  });

  it.each(['/', '/pricing', '/research/synthetic'])(
    'serves the SPA at %s', async (path: string) => {
      expect(await call(path)).toEqual({ status: 200, body: '<main>synthetic-spa</main>' });
    },
  );

  it('keeps unknown API paths out of the SPA', async () => {
    expect((await call('/api/unknown-synthetic')).status).toBe(404);
  });

  it('does not expose unprefixed API data', async () => {
    expect((await call('/config/queryFront')).body).not.toContain('"kind":"api"');
  });
});
