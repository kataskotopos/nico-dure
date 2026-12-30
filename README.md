# Bebé al día

App compartida para registrar el día a día de un bebé: lactancia (con cronómetro por lado),
biberón, pañales, medicación, sueño, sólidos, temperatura, baño, peso, largo y notas.
Es una web instalable, así que funciona igual en iPhone y en Android. Lo que carga
una persona aparece en los teléfonos de las demás.

- **Frontend:** React + Vite. Sin variables de entorno arranca en modo de prueba, con los datos solo en ese navegador.
- **Datos:** Supabase (Postgres con permisos por fila, tiempo real y una función que valida el código de entrada).
- **Sin conexión:** cada carga queda en una cola en el teléfono y se sube sola al volver la conexión.

## Puesta en marcha

1. En un proyecto de Supabase dedicado, ejecutar en orden los archivos de `supabase/migrations` en el SQL Editor.
2. Desplegar la función `supabase/functions/entrar` sin verificación de JWT: `supabase functions deploy entrar --no-verify-jwt`.
3. En el SQL Editor, crear la familia. Devuelve dos códigos de invitación, `admin` y `carer`:

   ```sql
   select * from private.create_family('Nombre', '2026-01-31');
   ```

4. Para las notificaciones, desplegar `supabase/functions/avisos` también con `--no-verify-jwt`, llamarla una vez con
   `{"accion":"clave"}` (crea sus claves) y ejecutar `supabase/cron.sql` con la dirección del proyecto.
5. En Vercel, definir `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`, y volver a desplegar.

Los códigos y los datos del bebé no van en este repositorio.

## Instalar en el teléfono

- **iPhone:** abrir en Safari, Compartir, *Agregar a inicio*. Abrirla desde el ícono y recién ahí poner el código:
  iOS no comparte la sesión entre Safari y la app instalada.
- **Android:** abrir en Chrome, menú, *Agregar a la pantalla principal*.

## Traer el historial de Mi bebé

En Ajustes, *Importar de Mi bebé*, elegir el CSV que exporta esa app. Importar dos veces el mismo archivo no duplica.
Ese archivo no va en este repositorio.

## Desarrollo

```bash
npm install
npm run dev
```

Los permisos se prueban contra un Postgres vacío y descartable:

```bash
DATABASE_URL=postgres://localhost/prueba npm test
```
