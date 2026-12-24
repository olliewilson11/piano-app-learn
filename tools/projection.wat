;; Dense row-major weights, sparse input, both float32. The first 64 KiB
;; page holds 1024 partial sums, 7296 inputs and the 1024 outputs at
;; byte offset 36864, all float32. The next 456
;; pages hold the original 7296 x 1024 weights. For each nonzero input
;; add its scaled weight row, in order, 16 output columns per iteration.
;; The pinned ONNX Runtime WASM backend sums blocks of 256 rows, then
;; adds each block to the running output. Match its rounding order.
(module
  (memory (export "memory") 457 457)
  (func (export "project")
    (local $x i32) (local $row i32) (local $col i32) (local $value v128)
    (memory.fill (i32.const 36864) (i32.const 0) (i32.const 4096))
    (memory.fill (i32.const 0) (i32.const 0) (i32.const 4096))
    (local.set $x (i32.const 4096))
    (local.set $row (i32.const 65536))
    (loop $rows
      (if (f32.ne (f32.load (local.get $x)) (f32.const 0)) (then
        (local.set $value (v128.load32_splat (local.get $x)))
        (local.set $col (i32.const 0))
        (loop $cols
          (v128.store offset=0 (local.get $col)
            (f32x4.add (v128.load offset=0 (local.get $col))
              (f32x4.mul (local.get $value) (v128.load offset=0 (i32.add (local.get $row) (local.get $col))))))
          (v128.store offset=16 (local.get $col)
            (f32x4.add (v128.load offset=16 (local.get $col))
              (f32x4.mul (local.get $value) (v128.load offset=16 (i32.add (local.get $row) (local.get $col))))))
          (v128.store offset=32 (local.get $col)
            (f32x4.add (v128.load offset=32 (local.get $col))
              (f32x4.mul (local.get $value) (v128.load offset=32 (i32.add (local.get $row) (local.get $col))))))
          (v128.store offset=48 (local.get $col)
            (f32x4.add (v128.load offset=48 (local.get $col))
              (f32x4.mul (local.get $value) (v128.load offset=48 (i32.add (local.get $row) (local.get $col))))))
          (local.set $col (i32.add (local.get $col) (i32.const 64)))
          (br_if $cols (i32.lt_u (local.get $col) (i32.const 4096))))))
      (local.set $x (i32.add (local.get $x) (i32.const 4)))
      (local.set $row (i32.add (local.get $row) (i32.const 4096)))
      ;; Each group spans 1024 input bytes. The final group has 128 rows.
      (if (i32.or (i32.eqz (i32.and (local.get $x) (i32.const 1023)))
                  (i32.eq (local.get $x) (i32.const 33280))) (then
        (local.set $col (i32.const 0))
        (loop $combine
          (v128.store offset=36864 (local.get $col)
            (f32x4.add (v128.load offset=36864 (local.get $col)) (v128.load (local.get $col))))
          (local.set $col (i32.add (local.get $col) (i32.const 16)))
          (br_if $combine (i32.lt_u (local.get $col) (i32.const 4096))))
        (memory.fill (i32.const 0) (i32.const 0) (i32.const 4096))))
      (br_if $rows (i32.lt_u (local.get $x) (i32.const 33280))))))
