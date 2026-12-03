BEGIN;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.roles WHERE id = 3 AND nombre <> 'limpieza')
       OR EXISTS (SELECT 1 FROM public.roles WHERE nombre = 'limpieza' AND id <> 3) THEN
        RAISE EXCEPTION 'El rol de limpieza o su identificador ya están en uso';
    END IF;
END $$;

INSERT INTO public.roles (id, nombre) VALUES (3, 'limpieza')
ON CONFLICT (id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('public.roles', 'id'),
              GREATEST((SELECT MAX(id) FROM public.roles), 3));

UPDATE public.usuarios SET rol_id = 3
WHERE email IN ('elena.salas@example.test', 'marco.luna@example.test');

COMMIT;
