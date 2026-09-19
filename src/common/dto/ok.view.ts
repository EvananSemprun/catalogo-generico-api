/**
 * Los archivos *.view.ts definen el CONTRATO DE RESPUESTA de la API. Son clases (no interfaces)
 * para que el plugin de Swagger las documente en openapi.json, de donde la web genera sus tipos.
 */
export class OkView {
  ok: true;
}
