-- CreateEnum
CREATE TYPE "TilesState" AS ENUM ('counting', 'pending', 'done', 'failed');

-- AlterTable: cast in place, a drop-and-add would lose every row's state
ALTER TABLE "datasets" ALTER COLUMN "tilesState" TYPE "TilesState" USING "tilesState"::"TilesState";
