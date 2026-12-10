-- DropForeignKey
ALTER TABLE "datasets" DROP CONSTRAINT "datasets_userId_fkey";

-- AddForeignKey
ALTER TABLE "datasets" ADD CONSTRAINT "datasets_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
