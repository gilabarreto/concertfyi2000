// Link vindo de API de terceiro só vira href se for http(s): bloqueia javascript: e afins.
export const safeUrl = (value) => (/^https?:\/\//i.test(value || "") ? value : undefined);
