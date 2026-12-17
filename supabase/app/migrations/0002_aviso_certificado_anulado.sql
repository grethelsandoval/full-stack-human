-- Aviso al builder cuando administración anula su certificado (tablero N3:
-- «El builder recibe un aviso con el motivo»). Solo amplía la lista de tipos:
-- no cambia ni borra datos guardados.

alter table avisos drop constraint avisos_tipo_check;
alter table avisos add constraint avisos_tipo_check check (tipo in (
  'check_incompleto', 'sesion_pagada', 'sesion_proxima', 'hora_de_entrar',
  'confirmar_sesion', 'liberacion_proxima', 'certificado_listo',
  'certificado_anulado', 'respuesta_reporte', 'sesion_no_realizada',
  'falta_reponible', 'nueva_reserva', 'modulo_devuelto'
));
