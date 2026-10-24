import { INestApplication, RequestMethod } from '@nestjs/common';

export function configureApiPrefix(app: Pick<INestApplication, 'setGlobalPrefix'>): void {
  app.setGlobalPrefix('/api', {
    // Exclude only the SPA controller's literal wildcard route metadata.
    exclude: [{ path: '\\*', method: RequestMethod.GET }],
  });
}
