# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Proyecto

TestType es una app de Angular 21 para practicar tests tipo examen por asignatura. Los datos (asignaturas y preguntas) viven en Supabase. Se publica en GitHub Pages: https://cebrianalvaro9.github.io/test-type/

La interfaz está en español: los textos visibles y las rutas (por ejemplo `/asignatura/:id`) van en español.

## Comandos

```bash
npm start                # ng serve en modo development (http://localhost:4200)
npm run build            # build de producción en dist/test-type/browser
npm run watch            # build de development en modo watch
npm test                 # tests unitarios (builder @angular/build:unit-test con Vitest + jsdom)
npx ng test --watch=false                          # una sola pasada, sin watch
npx ng test --include src/app/ruta/archivo.spec.ts # un único archivo de test
```

Ahora mismo no hay ningún archivo `*.spec.ts` ni linter configurado. El formato se hace con Prettier, configurado en `package.json`: `printWidth` de 100, comillas simples y parser `angular` para los `.html`. Además, `.editorconfig` fija una indentación de 2 espacios.

El despliegue es automático: cada push a `main` lanza `.github/workflows/deploy.yml`, que ejecuta `ng build --configuration production --base-href "/test-type/"` y publica en Pages. Cualquier cambio en el enrutado o en los assets debe funcionar bajo ese `base-href`.

El build de producción tiene budgets: inicial de 500kB (aviso) / 1MB (error) y estilos por componente de 4kB / 8kB.

## Arquitectura

Es una app standalone (sin NgModules), basada en signals y sin zone.js explícito. `app.config.ts` usa `provideRouter(routes, withComponentInputBinding())`, de modo que los parámetros de ruta llegan como `input()` de los componentes. Por ejemplo, `TestSimulator.id`.

**Flujo de datos**: el estado compartido está en `src/app/services/supabase.ts` (`SupabaseService`, `providedIn: 'root'`):
- `subjects` es un `resource()` que carga la tabla `subjects`.
- `selectedSubject` es un signal con el id de la asignatura.
- `tests` es un `resource()` reactivo a `selectedSubject` que carga la tabla `tests` filtrada por `subject_id`.

**Páginas** (`src/app/pages/`):
1. `subject-selector` (ruta `''`) lista las asignaturas y navega a `/asignatura/:id`.
2. `test-simulator` (ruta `asignatura/:id`) fija `selectedSubject` en `ngOnInit`. Si la asignatura no tiene tests, redirige a la ruta `''` mediante un `effect`. Según el signal local `testType`, alterna entre dos componentes hijos:
   - `test-selector`: elige el tipo de test (`'exam'`, `'moodle'` o `'mixto'`) y lo emite con `output()`.
   - `test-solver`: contiene toda la lógica del test. `filteredTests` es un `linkedSignal`: filtra por `type_exam` (`exam` → true, `moodle` → false, `mixto` → todas), baraja las preguntas y se recalcula cuando cambian los inputs. También puede sobrescribirse a mano: `repeatFails()` lo reduce a las preguntas falladas o sin responder y reinicia `userAnswers`. Los aciertos y el porcentaje son `computed`.

**Modelo** (`src/app/models/models.ts`): cada fila de `tests` es una pregunta. Su campo `query` (JSON) contiene `{ question, answers: string[], correct: number }`, donde `correct` es el índice de la respuesta correcta.

**Estilos**: Tailwind CSS v4 mediante PostCSS (`.postcssrc.json`, `@import "tailwindcss"` en `src/styles.css`). Se usan clases de utilidad directamente en las plantillas; no hay CSS por componente.

## Convenciones

- Usa las APIs modernas de Angular, como ya hace el código: `inject()`, `input()`/`output()`, `signal`/`computed`/`linkedSignal`/`resource`/`effect` y el control de flujo `@if`/`@for` en las plantillas. No uses decoradores `@Input`/`@Output` ni `BehaviorSubject`.
- Las plantillas van en un `.html` separado (`templateUrl`).
- Los selectores de las páginas usan el prefijo `app-`. Los subcomponentes de `test-simulator` no llevan prefijo (`test-selector`, `test-solver`).
- La URL y la clave pública de Supabase están en `src/environments/environment.ts` y acaban en el bundle del navegador. El acceso a los datos depende de las políticas RLS de Supabase, no de ocultar esa clave.
