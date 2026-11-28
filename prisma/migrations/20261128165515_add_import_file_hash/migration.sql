/*
  Warnings:

  - A unique constraint covering the columns `[fileHash]` on the table `ImportRun` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "ImportRun" ADD COLUMN     "fileHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "ImportRun_fileHash_key" ON "ImportRun"("fileHash");
