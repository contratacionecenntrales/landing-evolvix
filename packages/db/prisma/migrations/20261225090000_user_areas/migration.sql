-- Permisos por área del menú: vacío = todas las áreas de su rol
ALTER TABLE "User" ADD COLUMN "areas" TEXT[] DEFAULT ARRAY[]::TEXT[];
