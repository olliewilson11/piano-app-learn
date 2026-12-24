"""Rebuild the FFT-input graph from the pinned local export for comparison.

Development only. Run with Python 3 and onnx 1.20.1. No model data is
written to the repository or downloaded by this script.
"""
import hashlib
import sys
from pathlib import Path

import onnx


def main(source):
    original = source.read_bytes()
    if hashlib.sha256(original).hexdigest() != 'a77be8262d3742ce4d9e7d29146d8b17f5755650a7d2aee952bf5bf5ed190ac4':
        raise ValueError('Expected the original verified online.onnx export')
    model = onnx.load_model_from_string(original)
    graph = model.graph
    # The graph produces audio_buffer_out and signal_active before this
    # subgraph. The next operation consumes sqrt via the existing mel bank.
    expected = ['Slice', 'Reshape', 'Conv', 'Slice', 'Slice', 'Pow', 'Pow', 'Add', 'Sqrt']
    if ([n.op_type for n in graph.node[20:29]] != expected or
            graph.node[28].output[0] != 'sqrt' or graph.node[29].input[1] != 'sqrt'):
        raise ValueError('Unexpected spectrum operators')
    del graph.node[20:29]
    graph.input.append(onnx.helper.make_tensor_value_info('sqrt', onnx.TensorProto.FLOAT, [1, 1025, 1]))
    used = {name for node in graph.node for name in node.input}
    for tensor in list(graph.initializer):
        if tensor.name not in used:
            graph.initializer.remove(tensor)
    onnx.checker.check_model(model)
    output = model.SerializeToString()
    digest = hashlib.sha256(output).hexdigest()
    if digest != '811a9bc10d90f0fa6e6251fa91fbca6a11d81d5e966276bf06653ee8cd41c4ee':
        raise ValueError('Graph differs from the verified browser conversion')
    print('Confirmed the FFT graph', len(output), 'bytes', digest)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('Usage: python3 tools/check-spectrum-model.py /path/to/online.onnx')
    main(Path(sys.argv[1]))
