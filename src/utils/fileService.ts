import fs from "fs";

export class FileService {
  private static basePath = "uploads/";

  static removeFile(filename: string): void {
    if (!filename) return;

    const filePath = `${FileService.basePath}${filename}`;
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }

  static removeFiles(filenames: string[]): void {
    filenames.forEach((filename) => FileService.removeFile(filename));
  }

  static removeFileByPath(path: string): void {
    if (fs.existsSync(path)) {
      fs.unlinkSync(path);
    }
  }
}
