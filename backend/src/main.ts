import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = new DocumentBuilder().setTitle('PayLink API').setVersion('0.1.0').build();
  // Serves Swagger UI at /api/docs and the raw spec at /api/docs-json
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, config));
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
