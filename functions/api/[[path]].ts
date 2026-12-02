import { app, type Env } from "../../pages-api/app";

export const onRequest: PagesFunction<Env> = ({ request, env }) => app.fetch(request, env);
