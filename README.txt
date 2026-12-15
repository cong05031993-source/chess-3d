Đặt 6 file model vào thư mục này:
  king.glb  queen.glb  bishop.glb  knight.glb  rook.glb  pawn.glb

- Mỗi file là một quân cờ riêng (một mesh hoặc nhiều mesh đều được).
- Không cần đặt đáy tại y = 0 hay chỉnh tỷ lệ: game3d.js tự co giãn bằng THREE.Box3
  theo tỷ lệ Vua 100%, Hậu 90%, Tượng 78%, Mã 75%, Xe 70%, Tốt 50%.
- Màu và vật liệu trong file sẽ được thay bằng màu hai phe (hồng pastel / xanh dương).
- Nếu thiếu file nào, game dùng quân dựng sẵn thay thế để vẫn chơi được.
- Nếu Mã quay mặt lệch hướng, chỉnh FACING_OFFSET trong game3d.js.
