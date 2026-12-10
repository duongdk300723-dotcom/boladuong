import { rm } from 'node:fs/promises';

const generatedDirectories = ['dist', 'dev-dist'];
await Promise.all(
  generatedDirectories.map((directory) =>
    rm(new URL(`../${directory}`, import.meta.url), {
      recursive: true,
      force: true,
    }),
  ),
);
console.log('Đã xóa các thư mục build được tạo tự động.');
