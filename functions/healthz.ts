import { app, type Env } from "../pages-api/app";

export const onRequestGet: PagesFunction<Env> = ({ request, env }) => app.fetch(request, env);
