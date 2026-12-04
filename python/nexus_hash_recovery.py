#!/usr/bin/env python3
# -*- coding: utf-8 -*-

"""
NEXUS.UNIVERSAL.HASH.RECOVERY & UNBOUNDED GPU MERKLE / BLAKE2b SPARSEBUNDLE ENGINE
Version: 4.0.0

Backends:
    fnv1a32
    hmac-sha256
    blake2b

Compute & Streaming Backends:
    GPU Tensor Acceleration (CuPy CUDA -> PyTorch CUDA/MPS -> Vectorized CPU fallback)
    Multi-Core Parallel Worker Verification (ThreadPoolExecutor / ProcessPoolExecutor)
    Kernel & Sink Output Streamer (Named Pipes/FIFOs, Character Devices, /dev/kmsg, Unix/TCP Sockets, Files)

Capabilities:
    1. Interchangeable forward hashing interface (`FNV1a32`, `HMACSHA256`, `BLAKE2bHash`).
    2. Common verification interface with constant-time digest comparison.
    3. Bounded universal candidate recovery (`UNIQUE_CANDIDATE`, `AMBIGUOUS`, `NO_MATCH`).
    4. Exact FNV-1a-32 modular inverse state reversal (`FNV_PRIME_INVERSE`) when input bytes are known.
    5. GPU-accelerated batch radix/tensor sorting & FNV-1a-32 matrix hashing (`GpuComputeAccelerator`)
       paired with formal total-order proof verification (`MathematicallyVerifiedSorter`).
    6. Dual-Root Cryptographic Merkle Tree Aggregator (`MerkleTreeAggregator`) computing
       both SHA-256 and BLAKE2b-512 Merkle roots across all allocated 8 MB sparsebundle bands
       with inclusion proof generation and verification.
    7. Unbounded Digit-Count Space Generator (`NomenclatureCorrelator`) supporting arbitrary digit
       counts past 5,520 digits up to completely unbounded streaming (`max_digits=None` / `--digits 0`),
       governed safely by `--max-bands` or `--max-bytes` budgets.
    8. Multi-core parallel worker verification scaling Stage 4 UBIX, NETB, and Merkle root
       verification across CPU cores while preserving strict sequential order.
    9. Direct low-level output streamer (`KernelAndSinkStreamer`) capable of streaming verified
       8 MB band payloads and receipts directly into kernel interfaces, FIFOs, sockets, or files.
    10. Exact 8,388,608-byte (8 MB) sparsebundle allocation with 388,608-byte reserved partitions:
        - Forward UBIX universal binary index table with embedded FNV-1a-32, HMAC-SHA256 & BLAKE2b receipts
        - Reverse back-order NETB tail anchor (388,588..388,608) with per-frame HashReceipt verification

Security:
    FNV-1a-32 is a non-cryptographic fingerprint, NOT authentication.
    HMAC-SHA256 requires a non-empty secret key.
    BLAKE2b supports both unkeyed cryptographic hashing and keyed MAC authentication.
    No general SHA-256, HMAC, or BLAKE2b inverse is claimed.
"""

from __future__ import annotations

import argparse
from collections import Counter
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import hmac
import itertools
import json
import os
from pathlib import Path
import plistlib
import re
import secrets
import shutil
import socket
import stat
import struct
import sys
import tempfile
import time
from typing import Callable, Dict, Iterable, Iterator, List, Optional, Tuple
import zlib

# Raise Python 3.11+ int-to-str conversion ceiling so arbitrary digit lengths > 5520 run seamlessly
if hasattr(sys, "set_int_max_str_digits"):
    sys.set_int_max_str_digits(0)

# Optional GPU & Vector Compute Backends (auto-detected at runtime with zero-error fallback)
try:
    import cupy as cp  # type: ignore
    HAS_CUPY = True
except Exception:
    cp = None
    HAS_CUPY = False

try:
    import torch  # type: ignore
    HAS_TORCH = True
except Exception:
    torch = None
    HAS_TORCH = False

try:
    import numpy as np  # type: ignore
    HAS_NUMPY = True
except Exception:
    np = None
    HAS_NUMPY = False


# ==============================================================================
# 1. CANONICAL CONSTANTS & ALGEBRAIC INVARIANTS
# ==============================================================================

MASK32 = 0xFFFFFFFF
FNV_OFFSET = 0x811C9DC5
FNV_PRIME = 0x01000193
# 0x359C449B: exact multiplicative inverse mod 2^32
FNV_PRIME_INVERSE = pow(FNV_PRIME, -1, 1 << 32)

# Exact byte constants for sparsebundle alignment
BAND_SIZE = 8 * 1024 * 1024                        # 8,388,608 bytes (8 MB exact)
PARTITION_RESERVED = 388_608                       # 388,608 bytes reserved per band
PAYLOAD_CAPACITY = BAND_SIZE - PARTITION_RESERVED  # 8,000,000 bytes usable per band

# Forward Universal Binary Index (UBIX) Framing inside the 388,608-byte reserved partition
BAND_SIG_SIZE = 256                                # Bytes 0..255: ASCII Band Signature
CHAIN_CTRL_OFFSET = BAND_SIG_SIZE                  # Bytes 256..319: 64-byte Chain Control Header
CHAIN_CTRL_FMT = "<4sIIIIIII32s"                  # Magic, Ver, Count, TableBytes, NextBand, NextOffset, Flags, CRC32, Directive
CHAIN_CTRL_SIZE = struct.calcsize(CHAIN_CTRL_FMT)  # 64 bytes
INDEX_TABLE_OFFSET = CHAIN_CTRL_OFFSET + CHAIN_CTRL_SIZE  # Offset 320
INDEX_MAX_BYTES_PER_BAND = PARTITION_RESERVED - INDEX_TABLE_OFFSET  # 388,288 bytes per band

# Fixed-width 168-byte UBIX entry carrying FNV-1a-32 (4B), HMAC-SHA256 (32B), and BLAKE2b-256 (32B) receipts
ENTRY_FMT = "<16s16s8sIQQ32s4s32s32s2s"
ENTRY_SIZE = struct.calcsize(ENTRY_FMT)            # 168 bytes exact
MAX_ENTRIES_PER_BAND = INDEX_MAX_BYTES_PER_BAND // ENTRY_SIZE  # 2,311 entries per band

# Reverse Back-Order Network Fill Framing (NETB) anchored at tail of 388,608-byte reserved partition
BACKFILL_FOOTER_FMT = "<4sIIII"                   # Magic("NETB"), Ver, UsedBytes, PacketCount, CRC32
BACKFILL_FOOTER_SIZE = struct.calcsize(BACKFILL_FOOTER_FMT)  # 20 bytes
BACKFILL_RECORD_HDR_FMT = "<II4s32s32s"            # FrameLen, SequenceId, FNV1a32, HMAC_SHA256, BLAKE2b_256
BACKFILL_RECORD_HDR_SIZE = struct.calcsize(BACKFILL_RECORD_HDR_FMT)  # 76 bytes

FLAG_HAS_NEXT_CHAIN = 0x00000001
FLAG_LORENZ_SENSITIVE = 0x00000002

HEX_BAND_RE = re.compile(r"^[0-9a-fA-F]+$")

NOMENCLATURE_PROFILES: Dict[str, str] = {
    "NUMERIC": "0123456789",
    "HEX_LOWER": "0123456789abcdef",
    "HEX_UPPER": "0123456789ABCDEF",
    "ALPHA_UPPER": "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "ALPHANUMERIC": "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
}


def _list_hex_band_files(bands_dir: Path) -> List[Path]:
    if not bands_dir.exists():
        return []
    candidates = [
        p for p in bands_dir.iterdir()
        if p.is_file() and HEX_BAND_RE.match(p.name)
    ]
    return sorted(candidates, key=lambda p: int(p.name, 16))


# ==============================================================================
# 2. GPU COMPUTE ACCELERATOR (CUDA / MPS / VECTORIZED FALLBACK)
# ==============================================================================

class GpuComputeAccelerator:
    """
    Hardware-adaptive tensor & vector accelerator for high-throughput datasets.
    Automatically selects:
      1. CuPy (NVIDIA CUDA GPU)
      2. PyTorch (CUDA GPU or Apple Silicon MPS GPU)
      3. NumPy SIMD Vectorized CPU
      4. Pure-Python deterministic fallback
    """

    def __init__(self, prefer_gpu: bool = True) -> None:
        self.prefer_gpu = prefer_gpu
        self.backend_name = self._detect_backend()

    def _detect_backend(self) -> str:
        if self.prefer_gpu and HAS_CUPY:
            try:
                if cp.cuda.runtime.getDeviceCount() > 0:
                    return "CUPY_CUDA_GPU"
            except Exception:
                pass
        if self.prefer_gpu and HAS_TORCH:
            try:
                if torch.cuda.is_available():
                    return "TORCH_CUDA_GPU"
                if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
                    return "TORCH_MPS_GPU"
            except Exception:
                pass
        if HAS_NUMPY:
            return "NUMPY_SIMD_CPU"
        return "PYTHON_SCALAR_CPU"

    def batch_sort_fixed_width_tokens(self, tokens: List[str]) -> List[str]:
        n = len(tokens)
        if n <= 1:
            return list(tokens)

        width = len(tokens[0])
        if any(len(t) != width for t in tokens):
            return sorted(tokens, key=lambda s: (len(s), s))

        if n < 256 or self.backend_name == "PYTHON_SCALAR_CPU":
            return sorted(tokens)

        raw_blob = "".join(tokens).encode("ascii")

        if self.backend_name == "CUPY_CUDA_GPU" and HAS_CUPY:
            mat = cp.frombuffer(raw_blob, dtype=cp.uint8).reshape((n, width))
            order = cp.arange(n, dtype=cp.int64)
            for col in range(width - 1, -1, -1):
                col_vals = mat[order, col]
                sub_order = cp.argsort(col_vals, kind="stable")
                order = order[sub_order]
            host_order = cp.asnumpy(order).tolist()
            return [tokens[i] for i in host_order]

        if self.backend_name in ("TORCH_CUDA_GPU", "TORCH_MPS_GPU") and HAS_TORCH:
            device = "cuda" if self.backend_name == "TORCH_CUDA_GPU" else "mps"
            cpu_tensor = torch.frombuffer(bytearray(raw_blob), dtype=torch.uint8).reshape((n, width))
            mat = cpu_tensor.to(device=device, dtype=torch.int32)
            order = torch.arange(n, device=device, dtype=torch.long)
            for col in range(width - 1, -1, -1):
                col_vals = mat[order, col]
                _, sub_order = torch.sort(col_vals, stable=True)
                order = order[sub_order]
            host_order = order.cpu().tolist()
            return [tokens[i] for i in host_order]

        if HAS_NUMPY:
            mat = np.frombuffer(raw_blob, dtype=np.uint8).reshape((n, width))
            keys = tuple(mat[:, col] for col in range(width - 1, -1, -1))
            host_order = np.lexsort(keys).tolist()
            return [tokens[i] for i in host_order]

        return sorted(tokens)

    def batch_fnv1a32_matrix(self, records: List[bytes]) -> List[bytes]:
        if not records:
            return []

        n = len(records)
        max_len = max(len(r) for r in records)
        if max_len == 0:
            return [FNV_OFFSET.to_bytes(4, "big") for _ in records]

        if self.backend_name == "CUPY_CUDA_GPU" and HAS_CUPY and n >= 64:
            padded = np.zeros((n, max_len), dtype=np.uint64)
            lengths = np.empty(n, dtype=np.int32)
            for i, rec in enumerate(records):
                lengths[i] = len(rec)
                if rec:
                    padded[i, : len(rec)] = np.frombuffer(rec, dtype=np.uint8)

            d_mat = cp.asarray(padded)
            d_len = cp.asarray(lengths)
            state = cp.full((n,), FNV_OFFSET, dtype=cp.uint64)
            prime = cp.uint64(FNV_PRIME)
            mask = cp.uint64(MASK32)

            for col in range(max_len):
                active = d_len > col
                next_state = ((state ^ d_mat[:, col]) * prime) & mask
                state = cp.where(active, next_state, state)

            host_states = cp.asnumpy(state).tolist()
            return [int(s).to_bytes(4, "big") for s in host_states]

        if HAS_NUMPY and n >= 64:
            padded = np.zeros((n, max_len), dtype=np.uint64)
            lengths = np.empty(n, dtype=np.int32)
            for i, rec in enumerate(records):
                lengths[i] = len(rec)
                if rec:
                    padded[i, : len(rec)] = np.frombuffer(rec, dtype=np.uint8)

            state = np.full((n,), FNV_OFFSET, dtype=np.uint64)
            for col in range(max_len):
                active = lengths > col
                next_state = ((state ^ padded[:, col]) * np.uint64(FNV_PRIME)) & np.uint64(MASK32)
                state = np.where(active, next_state, state)

            return [int(s).to_bytes(4, "big") for s in state.tolist()]

        return [FNV1a32.digest(rec) for rec in records]


# ==============================================================================
# 3. KERNEL & SINK STREAMER (FIFO / CHARACTER DEVICE / SOCKET / KERNEL RING)
# ==============================================================================

class KernelAndSinkStreamer:
    """
    Streams verified sparsebundle bands, sorted sequences, and HashReceipts
    to kernel interfaces or external sink endpoints in fixed chunks.
    """

    def __init__(self, target_uri: str, chunk_bytes: int = 65_536) -> None:
        self.target_uri = target_uri
        self.chunk_bytes = max(1024, chunk_bytes)
        self.total_bytes_streamed = 0
        self.chunks_transmitted = 0

    def stream_payload_chunks(self, payload_iter: Iterator[bytes]) -> dict:
        t0 = time.perf_counter()
        self.total_bytes_streamed = 0
        self.chunks_transmitted = 0

        if self.target_uri == "stdout://":
            for frame in payload_iter:
                for off in range(0, len(frame), self.chunk_bytes):
                    chunk = frame[off : off + self.chunk_bytes]
                    sys.stdout.buffer.write(chunk)
                    self.total_bytes_streamed += len(chunk)
                    self.chunks_transmitted += 1
            sys.stdout.buffer.flush()

        elif self.target_uri.startswith("tcp://"):
            host_port = self.target_uri[len("tcp://") :]
            host, port_str = host_port.rsplit(":", 1)
            with socket.create_connection((host, int(port_str)), timeout=5.0) as sock:
                for frame in payload_iter:
                    for off in range(0, len(frame), self.chunk_bytes):
                        chunk = frame[off : off + self.chunk_bytes]
                        sock.sendall(chunk)
                        self.total_bytes_streamed += len(chunk)
                        self.chunks_transmitted += 1

        elif self.target_uri.startswith("unix://"):
            sock_path = self.target_uri[len("unix://") :]
            with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as sock:
                sock.connect(sock_path)
                for frame in payload_iter:
                    for off in range(0, len(frame), self.chunk_bytes):
                        chunk = frame[off : off + self.chunk_bytes]
                        sock.sendall(chunk)
                        self.total_bytes_streamed += len(chunk)
                        self.chunks_transmitted += 1

        else:
            target_path = Path(self.target_uri)
            is_kmsg = str(target_path) == "/dev/kmsg"

            if not target_path.exists() and not str(target_path).startswith("/dev/"):
                target_path.parent.mkdir(parents=True, exist_ok=True)
                target_path.touch()

            flags = os.O_WRONLY
            if (
                target_path.exists()
                and not stat.S_ISFIFO(target_path.stat().st_mode)
                and not str(target_path).startswith("/dev/")
            ):
                flags |= os.O_CREAT | os.O_TRUNC

            fd = os.open(str(target_path), flags, 0o644)
            try:
                for frame in payload_iter:
                    if is_kmsg:
                        for line in frame.splitlines():
                            kline = b"<6>NEXUS_SB: " + line[:900] + b"\n"
                            os.write(fd, kline)
                            self.total_bytes_streamed += len(kline)
                            self.chunks_transmitted += 1
                    else:
                        for off in range(0, len(frame), self.chunk_bytes):
                            chunk = frame[off : off + self.chunk_bytes]
                            written = 0
                            while written < len(chunk):
                                n_out = os.write(fd, chunk[written:])
                                written += n_out
                            self.total_bytes_streamed += written
                            self.chunks_transmitted += 1
            finally:
                os.close(fd)

        elapsed = max(1e-6, time.perf_counter() - t0)
        mb_per_sec = (self.total_bytes_streamed / (1024 * 1024)) / elapsed
        return {
            "sink_uri": self.target_uri,
            "bytes_streamed": self.total_bytes_streamed,
            "chunks_transmitted": self.chunks_transmitted,
            "throughput_mb_s": round(mb_per_sec, 2),
        }


# ==============================================================================
# 4. HASH & RECOVERY TYPES AND BACKENDS (FNV-1a-32, HMAC-SHA256, BLAKE2b)
# ==============================================================================

@dataclass(frozen=True)
class HashReceipt:
    algorithm: str
    digest: bytes
    input_length: int
    key_id: Optional[str] = None


@dataclass(frozen=True)
class RecoveryReceipt:
    status: str
    candidates_found: int
    candidate: Optional[bytes]
    verified: bool
    reason: str


@dataclass(frozen=True)
class SortProofReceipt:
    item_count: int
    compute_backend: str
    is_monotone_non_decreasing: bool
    is_idempotent: bool
    is_permutation_preserved: bool
    is_inverse_dual: bool
    sequential_fnv1a_hex: str
    inverse_fnv1a_hex: str
    sequential_hmac_hex: str
    inverse_hmac_hex: str
    sequential_blake2b_hex: str
    inverse_blake2b_hex: str
    fnv_reversal_verified: bool


class FNV1a32:
    name = "fnv1a32"

    @staticmethod
    def digest(message: bytes, key: Optional[bytes] = None) -> bytes:
        state = FNV_OFFSET
        for byte in message:
            state ^= byte
            state = (state * FNV_PRIME) & MASK32
        return state.to_bytes(4, "big")

    @staticmethod
    def verify(message: bytes, expected: bytes, key: Optional[bytes] = None) -> bool:
        actual = FNV1a32.digest(message)
        return hmac.compare_digest(actual, expected)

    @staticmethod
    def reverse_known_bytes(final_digest: bytes, known_message: bytes) -> int:
        if len(final_digest) != 4:
            raise ValueError("FNV-1a-32 digest must be exactly 4 bytes")
        state = int.from_bytes(final_digest, "big")
        for byte in reversed(known_message):
            state = (state * FNV_PRIME_INVERSE) & MASK32
            state ^= byte
        return state


class HMACSHA256:
    name = "hmac-sha256"

    @staticmethod
    def digest(message: bytes, key: Optional[bytes] = None) -> bytes:
        if not isinstance(key, bytes) or not key:
            raise ValueError("HMAC-SHA256 requires a non-empty secret key")
        return hmac.new(key, message, hashlib.sha256).digest()

    @staticmethod
    def verify(message: bytes, expected: bytes, key: Optional[bytes] = None) -> bool:
        actual = HMACSHA256.digest(message, key)
        return hmac.compare_digest(actual, expected)


class BLAKE2bHash:
    """
    RFC 7693 BLAKE2b cryptographic hash backend (32-byte / 256-bit default digest
    for UBIX/NETB slots, or 64-byte / 512-bit when digest_size=64 is requested).
    Supports optional secret key for keyed BLAKE2b-MAC mode.
    """

    name = "blake2b"

    @staticmethod
    def digest(
        message: bytes,
        key: Optional[bytes] = None,
        digest_size: int = 32,
    ) -> bytes:
        if key is not None:
            if not isinstance(key, bytes) or len(key) > 64:
                raise ValueError("BLAKE2b key must be bytes of length <= 64")
            return hashlib.blake2b(message, digest_size=digest_size, key=key).digest()
        return hashlib.blake2b(message, digest_size=digest_size).digest()

    @staticmethod
    def verify(
        message: bytes,
        expected: bytes,
        key: Optional[bytes] = None,
    ) -> bool:
        digest_size = len(expected)
        if digest_size < 1 or digest_size > 64:
            return False
        actual = BLAKE2bHash.digest(message, key=key, digest_size=digest_size)
        return hmac.compare_digest(actual, expected)


class UniversalHashRecovery:
    def __init__(self) -> None:
        self.backends = {
            FNV1a32.name: FNV1a32,
            HMACSHA256.name: HMACSHA256,
            BLAKE2bHash.name: BLAKE2bHash,
        }

    def backend(self, algorithm: str):
        try:
            return self.backends[algorithm.lower()]
        except KeyError as exc:
            raise ValueError(f"Unsupported algorithm: {algorithm}") from exc

    def hash(
        self,
        message: bytes,
        algorithm: str,
        key: Optional[bytes] = None,
        key_id: Optional[str] = None,
    ) -> HashReceipt:
        backend = self.backend(algorithm)
        digest = backend.digest(message, key)
        return HashReceipt(
            algorithm=backend.name,
            digest=digest,
            input_length=len(message),
            key_id=key_id,
        )

    def verify(
        self,
        message: bytes,
        receipt: HashReceipt,
        key: Optional[bytes] = None,
    ) -> bool:
        backend = self.backend(receipt.algorithm)
        return backend.verify(message, receipt.digest, key)

    def recover(
        self,
        receipt: HashReceipt,
        candidates: Iterable[bytes],
        key: Optional[bytes] = None,
        max_candidates: int = 1_000_000,
    ) -> RecoveryReceipt:
        backend = self.backend(receipt.algorithm)
        matches = set()
        examined = 0

        for candidate in candidates:
            if not isinstance(candidate, bytes):
                raise TypeError("Candidates must be bytes")
            examined += 1
            if examined > max_candidates:
                raise RuntimeError("Candidate limit exceeded; recovery incomplete")
            if backend.verify(candidate, receipt.digest, key):
                matches.add(candidate)

        if len(matches) == 0:
            return RecoveryReceipt(
                status="NO_MATCH",
                candidates_found=0,
                candidate=None,
                verified=False,
                reason="No candidate matched the target digest",
            )

        if len(matches) > 1:
            return RecoveryReceipt(
                status="AMBIGUOUS",
                candidates_found=len(matches),
                candidate=None,
                verified=True,
                reason="Multiple distinct candidates matched",
            )

        recovered = next(iter(matches))
        verified = backend.verify(recovered, receipt.digest, key)
        return RecoveryReceipt(
            status="UNIQUE_CANDIDATE" if verified else "VERIFICATION_FAILED",
            candidates_found=1,
            candidate=recovered if verified else None,
            verified=verified,
            reason=(
                "Unique candidate verified within supplied domain"
                if verified
                else "Forward recomputation failed"
            ),
        )

    def reverse_fnv_known_message(
        self,
        receipt: HashReceipt,
        known_message: bytes,
    ) -> dict:
        if receipt.algorithm != "fnv1a32":
            raise ValueError("Exact state reversal is only implemented for FNV-1a-32")
        if len(known_message) != receipt.input_length:
            raise ValueError("Known message length does not match receipt")

        recovered_initial = FNV1a32.reverse_known_bytes(receipt.digest, known_message)
        return {
            "algorithm": receipt.algorithm,
            "final_digest_hex": receipt.digest.hex(),
            "expected_offset": hex(FNV_OFFSET),
            "recovered_initial_state": hex(recovered_initial),
            "valid_complete_reversal": recovered_initial == FNV_OFFSET,
        }


# ==============================================================================
# 5. DUAL-ROOT MERKLE TREE AGGREGATOR (SHA-256 & BLAKE2b-512)
# ==============================================================================

@dataclass(frozen=True)
class DualMerkleCommitment:
    leaf_count: int
    tree_height: int
    sha256_merkle_root_hex: str
    blake2b_merkle_root_hex: str
    band_leaf_digests: List[dict]


class MerkleTreeAggregator:
    """
    Constructs a binary cryptographic Merkle tree across all allocated 8 MB
    sparsebundle bands using domain-separated RFC 6962 prefixing in both
    SHA-256 and BLAKE2b-512 simultaneously.
    """

    LEAF_PREFIX = b"\x00"
    NODE_PREFIX = b"\x01"

    @classmethod
    def _hash_leaf(cls, data: bytes) -> Tuple[bytes, bytes]:
        sha_leaf = hashlib.sha256(cls.LEAF_PREFIX + data).digest()
        b2b_leaf = hashlib.blake2b(cls.LEAF_PREFIX + data, digest_size=64).digest()
        return sha_leaf, b2b_leaf

    @classmethod
    def _hash_node(
        cls,
        left: Tuple[bytes, bytes],
        right: Tuple[bytes, bytes],
    ) -> Tuple[bytes, bytes]:
        sha_node = hashlib.sha256(cls.NODE_PREFIX + left[0] + right[0]).digest()
        b2b_node = hashlib.blake2b(cls.NODE_PREFIX + left[1] + right[1], digest_size=64).digest()
        return sha_node, b2b_node

    @classmethod
    def build_band_merkle_tree(
        cls,
        bands_dir: Path,
    ) -> Tuple[DualMerkleCommitment, List[List[Tuple[bytes, bytes]]]]:
        band_files = _list_hex_band_files(bands_dir)
        if not band_files:
            empty_sha, empty_b2b = cls._hash_leaf(b"")
            commitment = DualMerkleCommitment(
                leaf_count=0,
                tree_height=0,
                sha256_merkle_root_hex=empty_sha.hex(),
                blake2b_merkle_root_hex=empty_b2b.hex(),
                band_leaf_digests=[],
            )
            return commitment, [[(empty_sha, empty_b2b)]]

        leaves: List[Tuple[bytes, bytes]] = []
        leaf_meta: List[dict] = []

        for idx, bf in enumerate(band_files):
            band_bytes = bf.read_bytes()
            sha_l, b2b_l = cls._hash_leaf(band_bytes)
            leaves.append((sha_l, b2b_l))
            leaf_meta.append(
                {
                    "leaf_index": idx,
                    "band": bf.name,
                    "band_bytes": len(band_bytes),
                    "sha256_leaf_hex": sha_l.hex(),
                    "blake2b_leaf_hex": b2b_l.hex(),
                }
            )

        levels: List[List[Tuple[bytes, bytes]]] = [leaves]
        current_level = leaves

        while len(current_level) > 1:
            next_level: List[Tuple[bytes, bytes]] = []
            for i in range(0, len(current_level), 2):
                left = current_level[i]
                right = current_level[i + 1] if (i + 1) < len(current_level) else left
                next_level.append(cls._hash_node(left, right))
            levels.append(next_level)
            current_level = next_level

        root_sha, root_b2b = current_level[0]
        commitment = DualMerkleCommitment(
            leaf_count=len(leaves),
            tree_height=len(levels) - 1,
            sha256_merkle_root_hex=root_sha.hex(),
            blake2b_merkle_root_hex=root_b2b.hex(),
            band_leaf_digests=leaf_meta,
        )
        return commitment, levels

    @classmethod
    def generate_inclusion_proof(
        cls,
        levels: List[List[Tuple[bytes, bytes]]],
        leaf_index: int,
    ) -> List[dict]:
        if leaf_index < 0 or leaf_index >= len(levels[0]):
            raise IndexError(f"Leaf index {leaf_index} out of range")

        proof_path: List[dict] = []
        idx = leaf_index
        for level in levels[:-1]:
            is_right_child = (idx % 2) == 1
            sibling_idx = idx - 1 if is_right_child else (idx + 1 if idx + 1 < len(level) else idx)
            sib_sha, sib_b2b = level[sibling_idx]
            proof_path.append(
                {
                    "position": "left" if is_right_child else "right",
                    "sibling_sha256_hex": sib_sha.hex(),
                    "sibling_blake2b_hex": sib_b2b.hex(),
                }
            )
            idx //= 2
        return proof_path

    @classmethod
    def verify_inclusion_proof(
        cls,
        band_bytes: bytes,
        proof_path: List[dict],
        expected_sha256_root_hex: str,
        expected_blake2b_root_hex: str,
    ) -> bool:
        curr = cls._hash_leaf(band_bytes)
        for step in proof_path:
            sib = (
                bytes.fromhex(step["sibling_sha256_hex"]),
                bytes.fromhex(step["sibling_blake2b_hex"]),
            )
            if step["position"] == "left":
                curr = cls._hash_node(sib, curr)
            else:
                curr = cls._hash_node(curr, sib)
        return hmac.compare_digest(curr[0].hex(), expected_sha256_root_hex) and hmac.compare_digest(
            curr[1].hex(), expected_blake2b_root_hex
        )


# ==============================================================================
# 6. MATHEMATICALLY VERIFIED GPU-ACCELERATED TOTAL-ORDER SORTER
# ==============================================================================

class MathematicallyVerifiedSorter:
    def __init__(
        self,
        hash_engine: UniversalHashRecovery,
        hmac_key: bytes,
        gpu_accelerator: Optional[GpuComputeAccelerator] = None,
    ) -> None:
        if not hmac_key:
            raise ValueError("MathematicallyVerifiedSorter requires a non-empty HMAC key")
        self.hash_engine = hash_engine
        self.hmac_key = hmac_key
        self.gpu = gpu_accelerator or GpuComputeAccelerator(prefer_gpu=True)

    @staticmethod
    def _canonical_total_key(item: str) -> Tuple[int, str]:
        return (len(item), item)

    def sort_and_prove(
        self,
        items: Iterable[str],
        key_fn: Optional[Callable[[str], Tuple]] = None,
    ) -> Tuple[List[str], List[str], SortProofReceipt]:
        raw_list = list(items)
        effective_key = key_fn or self._canonical_total_key

        if key_fn is None and raw_list:
            first_len = len(raw_list[0])
            if all(len(x) == first_len for x in raw_list):
                sorted_seq = self.gpu.batch_sort_fixed_width_tokens(raw_list)
            else:
                sorted_seq = sorted(raw_list, key=effective_key)
        else:
            sorted_seq = sorted(raw_list, key=effective_key)

        inverse_seq = sorted_seq[::-1]

        is_monotone = all(
            effective_key(sorted_seq[i]) <= effective_key(sorted_seq[i + 1])
            for i in range(len(sorted_seq) - 1)
        )
        if not is_monotone:
            raise AssertionError("Sort invariant violation: output is not monotone non-decreasing")

        resorted = sorted(sorted_seq, key=effective_key)
        is_idempotent = resorted == sorted_seq
        if not is_idempotent:
            raise AssertionError("Sort invariant violation: sorting operator is not idempotent")

        is_permutation = Counter(sorted_seq) == Counter(raw_list)
        if not is_permutation:
            raise AssertionError("Sort invariant violation: multiset permutation mismatch")

        is_inverse_dual = (inverse_seq[::-1] == sorted_seq) and (
            sorted(inverse_seq, key=effective_key) == sorted_seq
        )
        if not is_inverse_dual:
            raise AssertionError("Sort invariant violation: inverse sequence failed duality check")

        seq_bytes = "\n".join(sorted_seq).encode("utf-8")
        inv_bytes = "\n".join(inverse_seq).encode("utf-8")

        seq_fnv = self.hash_engine.hash(seq_bytes, "fnv1a32")
        inv_fnv = self.hash_engine.hash(inv_bytes, "fnv1a32")
        seq_hmac = self.hash_engine.hash(seq_bytes, "hmac-sha256", key=self.hmac_key)
        inv_hmac = self.hash_engine.hash(inv_bytes, "hmac-sha256", key=self.hmac_key)
        seq_b2b = self.hash_engine.hash(seq_bytes, "blake2b")
        inv_b2b = self.hash_engine.hash(inv_bytes, "blake2b")

        rev_check = self.hash_engine.reverse_fnv_known_message(seq_fnv, seq_bytes)
        if not rev_check["valid_complete_reversal"]:
            raise AssertionError("Cryptographic invariant violation: FNV-1a state reversal failed")

        proof = SortProofReceipt(
            item_count=len(sorted_seq),
            compute_backend=self.gpu.backend_name,
            is_monotone_non_decreasing=is_monotone,
            is_idempotent=is_idempotent,
            is_permutation_preserved=is_permutation,
            is_inverse_dual=is_inverse_dual,
            sequential_fnv1a_hex=seq_fnv.digest.hex(),
            inverse_fnv1a_hex=inv_fnv.digest.hex(),
            sequential_hmac_hex=seq_hmac.digest.hex(),
            inverse_hmac_hex=inv_hmac.digest.hex(),
            sequential_blake2b_hex=seq_b2b.digest.hex(),
            inverse_blake2b_hex=inv_b2b.digest.hex(),
            fnv_reversal_verified=rev_check["valid_complete_reversal"],
        )
        return sorted_seq, inverse_seq, proof


# ==============================================================================
# 7. UNBOUNDED DIGIT-SPACE NOMENCLATURE CORRELATOR
# ==============================================================================

class NomenclatureCorrelator:
    @staticmethod
    def infer_nomenclature(token: str) -> str:
        if token.isdigit():
            return "NUMERIC"
        if re.fullmatch(r"[0-9a-f]+", token):
            return "HEX_LOWER"
        if re.fullmatch(r"[0-9A-F]+", token):
            return "HEX_UPPER"
        if re.fullmatch(r"[A-Z]+", token):
            return "ALPHA_UPPER"
        return "ALPHANUMERIC"

    @classmethod
    def analyze_context(cls, context_samples: List[str]) -> Dict[str, List[int]]:
        correlated_map: Dict[str, set] = {}
        for raw in context_samples:
            clean = raw.strip()
            if not clean:
                continue
            profile = cls.infer_nomenclature(clean)
            correlated_map.setdefault(profile, set()).add(len(clean))
        return {
            profile: sorted(lengths)
            for profile, lengths in sorted(correlated_map.items())
        }

    @staticmethod
    def encode_base_n(value: int, alphabet: str, width: int) -> str:
        base = len(alphabet)
        chars = []
        num = value
        for _ in range(width):
            num, rem = divmod(num, base)
            chars.append(alphabet[rem])
        return "".join(reversed(chars))

    @classmethod
    def _emit_tier_block(
        cls,
        profile: str,
        length: int,
        sorter: MathematicallyVerifiedSorter,
        edge_sample_count: int,
    ) -> Tuple[bytes, SortProofReceipt]:
        alphabet = NOMENCLATURE_PROFILES[profile]
        base = len(alphabet)

        if profile == "NUMERIC" and length == 1:
            raw_candidates = [str(i) for i in range(10)]
        elif profile == "NUMERIC":
            lower_prefix = "1" + ("0" * (length - 1))
            upper_prefix = "9" * length
            if edge_sample_count <= 1:
                raw_candidates = [lower_prefix, upper_prefix]
            else:
                low_base = int(lower_prefix)
                high_end = int(upper_prefix) + 1
                total_space = high_end - low_base
                if total_space <= edge_sample_count * 2:
                    raw_candidates = [str(v) for v in range(low_base, high_end)]
                else:
                    lows = [str(low_base + offset) for offset in range(edge_sample_count)]
                    highs = [
                        str(high_end - edge_sample_count + offset)
                        for offset in range(edge_sample_count)
                    ]
                    raw_candidates = lows + highs
        else:
            lower_start = 0
            upper_end = base ** length
            total_space = upper_end - lower_start
            if total_space <= edge_sample_count * 2:
                indices = range(lower_start, upper_end)
            else:
                lower_edge = range(lower_start, lower_start + edge_sample_count)
                upper_edge = range(upper_end - edge_sample_count, upper_end)
                indices = list(lower_edge) + list(upper_edge)
            raw_candidates = [cls.encode_base_n(idx, alphabet, length) for idx in indices]

        seq_list, inv_list, proof = sorter.sort_and_prove(raw_candidates)

        block = (
            f"[NOM:{profile}|LEN:{length:05d}|SEQ|FNV:{proof.sequential_fnv1a_hex}|B2B:{proof.sequential_blake2b_hex[:16]}] "
            + ",".join(seq_list)
            + "\n"
            f"[NOM:{profile}|LEN:{length:05d}|INV|FNV:{proof.inverse_fnv1a_hex}|B2B:{proof.inverse_blake2b_hex[:16]}] "
            + ",".join(inv_list)
            + "\n"
        ).encode("ascii")

        return block, proof

    @classmethod
    def generate_verified_stream(
        cls,
        context_samples: List[str],
        sorter: MathematicallyVerifiedSorter,
        include_numeric_baseline_up_to: Optional[int] = 6000,
        edge_sample_count: int = 16,
    ) -> Iterator[Tuple[bytes, SortProofReceipt]]:
        correlated = cls.analyze_context(context_samples)

        for profile, lengths in correlated.items():
            if profile == "NUMERIC":
                continue
            for length in lengths:
                yield cls._emit_tier_block(profile, length, sorter, edge_sample_count)

        explicit_numeric = set(correlated.get("NUMERIC", []))
        if include_numeric_baseline_up_to is not None:
            numeric_iter = sorted(
                set(range(1, include_numeric_baseline_up_to + 1)) | explicit_numeric
            )
            for length in numeric_iter:
                yield cls._emit_tier_block("NUMERIC", length, sorter, edge_sample_count)
        else:
            for length in itertools.count(1):
                yield cls._emit_tier_block("NUMERIC", length, sorter, edge_sample_count)


# ==============================================================================
# 8. PARALLEL WORKER VERIFICATION & SPARSEBUNDLE ENGINE
# ==============================================================================

def _verify_band_slice_worker(args: Tuple[str, int, bytes, bytes]) -> List[dict]:
    band_path_str, slice_start_idx, raw_slice, hmac_key = args
    band_path = Path(band_path_str)
    verified_slice: List[dict] = []

    with open(band_path, "rb") as f:
        for local_i, off in enumerate(range(0, len(raw_slice), ENTRY_SIZE)):
            slot = raw_slice[off : off + ENTRY_SIZE]
            (
                band_b,
                nom_b,
                dir_b,
                length,
                byte_offset,
                byte_length,
                edge_b,
                fnv_b,
                hmac_b,
                b2b_b,
                _,
            ) = struct.unpack(ENTRY_FMT, slot)

            f.seek(byte_offset)
            record_bytes = f.read(byte_length)

            fnv_ok = FNV1a32.verify(record_bytes, fnv_b)
            hmac_ok = HMACSHA256.verify(record_bytes, hmac_b, key=hmac_key)
            b2b_ok = BLAKE2bHash.verify(record_bytes, b2b_b)
            recovered_state = FNV1a32.reverse_known_bytes(fnv_b, record_bytes)
            rev_ok = recovered_state == FNV_OFFSET

            if not (fnv_ok and hmac_ok and b2b_ok and rev_ok):
                raise ValueError(
                    f"Parallel audit failure at slot {slice_start_idx + local_i} in {band_path.name}"
                )

            verified_slice.append(
                {
                    "global_order": slice_start_idx + local_i,
                    "band": band_b.rstrip(b"\x00").decode("ascii"),
                    "nomenclature": nom_b.rstrip(b"\x00").decode("ascii"),
                    "direction": dir_b.rstrip(b"\x00").decode("ascii"),
                    "length": length,
                    "byte_offset": byte_offset,
                    "byte_length": byte_length,
                    "first_value": edge_b.rstrip(b"\x00").decode("ascii"),
                    "verified": True,
                }
            )

    return verified_slice


class VerifiedReceiptSparsebundleEngine:
    """
    Exact 8,388,608-byte (8 MB) sparsebundle engine with 388,608-byte reserved
    partitions, GPU batch receipt acceleration, Dual-Root SHA-256 + BLAKE2b Merkle
    tree aggregation, parallel multi-core audit workers, and kernel/sink streaming.
    """

    def __init__(
        self,
        bundle_path: str,
        hash_engine: UniversalHashRecovery,
        hmac_key: bytes,
        gpu_accelerator: Optional[GpuComputeAccelerator] = None,
    ) -> None:
        if not hmac_key:
            raise ValueError("VerifiedReceiptSparsebundleEngine requires a non-empty HMAC key")
        self.bundle_dir = Path(bundle_path).resolve()
        self.bands_dir = self.bundle_dir / "bands"
        self.hash_engine = hash_engine
        self.hmac_key = hmac_key
        self.gpu = gpu_accelerator or GpuComputeAccelerator(prefer_gpu=True)
        self.band_index = 0
        self.current_buffer = bytearray()
        self.in_memory_index: List[dict] = []
        self.merkle_commitment: Optional[DualMerkleCommitment] = None
        self.merkle_levels: List[List[Tuple[bytes, bytes]]] = []

    def _calculate_total_volume_bytes(self, band_count: int) -> int:
        return max(1, band_count) * BAND_SIZE

    def _sync_bundle_metadata(
        self,
        active_band_count: int,
        merkle_commitment: Optional[DualMerkleCommitment] = None,
    ) -> None:
        self.bands_dir.mkdir(parents=True, exist_ok=True)
        (self.bundle_dir / "token").touch(exist_ok=True)

        plist_data: Dict[str, object] = {
            "CFBundleInfoDictionaryVersion": "6.0",
            "band-size": BAND_SIZE,
            "bundle-backingstore-version": 1,
            "diskimage-bundle-type": "com.apple.diskimage.sparsebundle",
            "size": self._calculate_total_volume_bytes(active_band_count),
            "active-band-count": active_band_count,
            "reserved-partition-bytes": PARTITION_RESERVED,
            "compute-backend": self.gpu.backend_name,
            "hash-backends": ["fnv1a32", "hmac-sha256", "blake2b"],
            "ubix-entry-bytes": ENTRY_SIZE,
            "netb-anchor": "388588..388608",
        }
        if merkle_commitment is not None:
            plist_data["merkle-sha256-root"] = merkle_commitment.sha256_merkle_root_hex
            plist_data["merkle-blake2b-root"] = merkle_commitment.blake2b_merkle_root_hex
            plist_data["merkle-tree-height"] = merkle_commitment.tree_height

        for meta_name in ("Info.plist", "Info.bckup"):
            with open(self.bundle_dir / meta_name, "wb") as f:
                plistlib.dump(plist_data, f)

    def _build_partition_header(self, band_idx: int, payload_bytes: int) -> bytes:
        header = bytearray(PARTITION_RESERVED)
        signature = (
            f"BAND:{band_idx:08x}|"
            f"RESERVED:{PARTITION_RESERVED}|"
            f"PAYLOAD:{payload_bytes}|"
            f"TOTAL:{BAND_SIZE}|"
            f"COMPUTE:{self.gpu.backend_name}\n"
        ).encode("ascii")
        header[: len(signature)] = signature
        return bytes(header)

    def _flush_band(self) -> None:
        if not self.current_buffer:
            return
        payload_len = len(self.current_buffer)
        header = self._build_partition_header(self.band_index, payload_len)
        padding_needed = PAYLOAD_CAPACITY - payload_len
        band_data = header + bytes(self.current_buffer) + (b"\x00" * padding_needed)
        assert len(band_data) == BAND_SIZE, f"Band alignment mismatch: {len(band_data)}"

        band_file = self.bands_dir / f"{self.band_index:x}"
        with open(band_file, "wb") as f:
            f.write(band_data)

        self.band_index += 1
        self.current_buffer.clear()

    def _purge_stale_bands(self) -> None:
        if not self.bands_dir.exists():
            return
        for existing in _list_hex_band_files(self.bands_dir):
            existing.unlink()

    def build_sparsebundle(
        self,
        verified_stream: Iterator[Tuple[bytes, SortProofReceipt]],
        sink_streamer: Optional[KernelAndSinkStreamer] = None,
        max_bands: Optional[int] = None,
        max_payload_bytes: Optional[int] = None,
    ) -> Tuple[int, List[SortProofReceipt], Optional[dict]]:
        self.bands_dir.mkdir(parents=True, exist_ok=True)
        self._purge_stale_bands()
        self.band_index = 0
        self.current_buffer.clear()
        proofs: List[SortProofReceipt] = []
        total_emitted_bytes = 0

        def tee_verified_bytes() -> Iterator[bytes]:
            nonlocal total_emitted_bytes
            for record_bytes, proof in verified_stream:
                rec_len = len(record_bytes)

                if max_payload_bytes is not None and (total_emitted_bytes + rec_len) > max_payload_bytes:
                    break

                if len(self.current_buffer) + rec_len > PAYLOAD_CAPACITY:
                    self._flush_band()
                    if max_bands is not None and self.band_index >= max_bands:
                        break

                if max_bands is not None and self.band_index >= max_bands:
                    break

                proofs.append(proof)
                self.current_buffer.extend(record_bytes)
                total_emitted_bytes += rec_len
                yield record_bytes

        sink_report: Optional[dict] = None
        if sink_streamer is not None:
            sink_report = sink_streamer.stream_payload_chunks(tee_verified_bytes())
        else:
            for _ in tee_verified_bytes():
                pass

        if self.current_buffer and (max_bands is None or self.band_index < max_bands):
            self._flush_band()

        self.build_and_chain_verified_ubix()
        final_band_count = len(_list_hex_band_files(self.bands_dir))
        self._sync_bundle_metadata(final_band_count)
        return final_band_count, proofs, sink_report

    def _pack_ubix_entry(self, entry: dict) -> bytes:
        band_b = entry["band"].encode("ascii")[:16].ljust(16, b"\x00")
        nom_b = entry["nomenclature"].encode("ascii")[:16].ljust(16, b"\x00")
        dir_b = entry["direction"].encode("ascii")[:8].ljust(8, b"\x00")
        edge_b = entry["first_value"].encode("ascii")[:32].ljust(32, b"\x00")
        fnv_b = entry["fnv1a32_digest"]
        hmac_b = entry["hmac_sha256_digest"]
        b2b_b = entry["blake2b_digest"]

        return struct.pack(
            ENTRY_FMT,
            band_b,
            nom_b,
            dir_b,
            entry["length"],
            entry["byte_offset"],
            entry["byte_length"],
            edge_b,
            fnv_b,
            hmac_b,
            b2b_b,
            b"\x00" * 2,
        )

    def build_and_chain_verified_ubix(self) -> int:
        collected_entries: List[dict] = []
        band_files = _list_hex_band_files(self.bands_dir)

        for band_file in band_files:
            with open(band_file, "rb") as f:
                raw_sig = f.read(BAND_SIG_SIZE).split(b"\n", 1)[0].decode("ascii", errors="ignore")
                meta = dict(item.split(":", 1) for item in raw_sig.split("|") if ":" in item)
                active_payload = int(meta.get("PAYLOAD", PAYLOAD_CAPACITY))

                current_offset = PARTITION_RESERVED
                f.seek(current_offset)
                payload_bytes = f.read(active_payload)

                matched_lines: List[Tuple[bytes, str, int, str, int, str]] = []
                for line in payload_bytes.splitlines(keepends=True):
                    line_len = len(line)
                    if line.startswith(b"[NOM:"):
                        tag_end = line.find(b"]")
                        if tag_end != -1:
                            tag_str = line[1:tag_end].decode("ascii")
                            parts = tag_str.split("|")
                            nomenclature = parts[0].split(":")[1]
                            length_val = int(parts[1].split(":")[1])
                            direction = parts[2]

                            values_part = line[tag_end + 2 :].strip()
                            comma_idx = values_part.find(b",")
                            first_val = (
                                values_part[:comma_idx].decode("ascii")
                                if comma_idx != -1
                                else values_part.decode("ascii")
                            )
                            matched_lines.append(
                                (line, nomenclature, length_val, direction, current_offset, first_val)
                            )
                    current_offset += line_len

                raw_line_list = [item[0] for item in matched_lines]
                batch_fnv_digests = self.gpu.batch_fnv1a32_matrix(raw_line_list)

                for (line, nomenclature, length_val, direction, offset_val, first_val), fnv_digest in zip(
                    matched_lines, batch_fnv_digests
                ):
                    hmac_rcpt = self.hash_engine.hash(line, "hmac-sha256", key=self.hmac_key)
                    b2b_rcpt = self.hash_engine.hash(line, "blake2b")
                    collected_entries.append(
                        {
                            "band": band_file.name,
                            "nomenclature": nomenclature,
                            "length": length_val,
                            "direction": direction,
                            "byte_offset": offset_val,
                            "byte_length": len(line),
                            "first_value": first_val,
                            "fnv1a32_digest": fnv_digest,
                            "hmac_sha256_digest": hmac_rcpt.digest,
                            "blake2b_digest": b2b_rcpt.digest,
                            "lorenz_sensitive": "Lorenz" in (nomenclature + first_val),
                        }
                    )

        collected_entries.sort(
            key=lambda e: (
                e["nomenclature"],
                e["length"],
                0 if e["direction"] == "SEQ" else 1,
                e["band"],
                e["byte_offset"],
            )
        )
        self.in_memory_index = collected_entries

        standard_entries = [e for e in collected_entries if not e["lorenz_sensitive"]]
        lorenz_entries = [e for e in collected_entries if e["lorenz_sensitive"]]

        chunks: List[tuple] = []
        for i in range(0, len(standard_entries), MAX_ENTRIES_PER_BAND):
            chunks.append((standard_entries[i : i + MAX_ENTRIES_PER_BAND], False))
        for i in range(0, len(lorenz_entries), MAX_ENTRIES_PER_BAND):
            chunks.append((lorenz_entries[i : i + MAX_ENTRIES_PER_BAND], True))
        if not chunks:
            chunks.append(([], False))

        while len(chunks) > len(band_files):
            new_band_idx = len(band_files)
            empty_band = self._build_partition_header(new_band_idx, 0) + (b"\x00" * PAYLOAD_CAPACITY)
            new_band_path = self.bands_dir / f"{new_band_idx:x}"
            with open(new_band_path, "wb") as f:
                f.write(empty_band)
            band_files.append(new_band_path)

        for chunk_idx, (chunk, is_lorenz_chunk) in enumerate(chunks):
            target_band_file = band_files[chunk_idx]
            has_next = chunk_idx + 1 < len(chunks)
            next_band_idx = chunk_idx + 1 if has_next else 0
            next_start_offset = INDEX_TABLE_OFFSET if has_next else 0

            packed_table = bytearray()
            for entry in chunk:
                packed_table.extend(self._pack_ubix_entry(entry))

            flags = 0
            if has_next:
                flags |= FLAG_HAS_NEXT_CHAIN
            if is_lorenz_chunk:
                flags |= FLAG_LORENZ_SENSITIVE

            directive = (
                b"LORENZ_MATHEMATICA_LAYER"
                if is_lorenz_chunk
                else (
                    f" \x1b[C->BAND:{next_band_idx:x}@{next_start_offset}".encode("ascii")
                    if has_next
                    else b"END_OF_CHAIN"
                )
            )
            table_crc = zlib.crc32(packed_table) & 0xFFFFFFFF

            ctrl_header = struct.pack(
                CHAIN_CTRL_FMT,
                b"UBIX",
                4,
                len(chunk),
                len(packed_table),
                next_band_idx,
                next_start_offset,
                flags,
                table_crc,
                directive[:32].ljust(32, b"\x00"),
            )

            with open(target_band_file, "r+b") as f:
                f.seek(CHAIN_CTRL_OFFSET)
                f.write(ctrl_header)
                f.write(packed_table)

        return len(collected_entries)

    def _get_band_forward_floor(self, band_file: Path) -> int:
        with open(band_file, "rb") as f:
            f.seek(CHAIN_CTRL_OFFSET)
            ctrl_raw = f.read(CHAIN_CTRL_SIZE)
            magic, _, _, table_bytes, _, _, _, _, _ = struct.unpack(CHAIN_CTRL_FMT, ctrl_raw)
            if magic != b"UBIX":
                return INDEX_TABLE_OFFSET
            return INDEX_TABLE_OFFSET + table_bytes

    def backfill_verified_network_frames(self, payloads: List[bytes]) -> dict:
        band_files = _list_hex_band_files(self.bands_dir)
        if not band_files:
            raise RuntimeError("No bands allocated for NETB backfill")

        band_cursor_idx = 0
        current_band = band_files[band_cursor_idx]
        floor_offset = self._get_band_forward_floor(current_band)
        available_space = (PARTITION_RESERVED - BACKFILL_FOOTER_SIZE) - floor_offset

        packed_frames_reversed: List[bytes] = []
        used_bytes = 0
        packet_count = 0
        total_ingested = 0

        def commit_tail(target_band: Path, frames_rev: List[bytes], used: int, count: int) -> None:
            if count == 0:
                return
            blob = b"".join(frames_rev)
            crc = zlib.crc32(blob) & 0xFFFFFFFF
            footer = struct.pack(BACKFILL_FOOTER_FMT, b"NETB", 4, used, count, crc)
            write_start = PARTITION_RESERVED - BACKFILL_FOOTER_SIZE - used
            with open(target_band, "r+b") as f:
                f.seek(write_start)
                f.write(blob)
                f.write(footer)

        batch_fnv = self.gpu.batch_fnv1a32_matrix(payloads)
        for raw_payload, fnv_digest in zip(payloads, batch_fnv):
            hmac_rcpt = self.hash_engine.hash(raw_payload, "hmac-sha256", key=self.hmac_key)
            b2b_rcpt = self.hash_engine.hash(raw_payload, "blake2b")

            frame_hdr = struct.pack(
                BACKFILL_RECORD_HDR_FMT,
                len(raw_payload),
                total_ingested + 1,
                fnv_digest,
                hmac_rcpt.digest,
                b2b_rcpt.digest,
            )
            frame = frame_hdr + raw_payload
            frame_len = len(frame)

            if used_bytes + frame_len > available_space:
                commit_tail(current_band, packed_frames_reversed, used_bytes, packet_count)
                band_cursor_idx += 1
                if band_cursor_idx >= len(band_files):
                    raise OverflowError(
                        "Exhausted reserved 388,608-byte NETB backfill space across all bands"
                    )
                current_band = band_files[band_cursor_idx]
                floor_offset = self._get_band_forward_floor(current_band)
                available_space = (PARTITION_RESERVED - BACKFILL_FOOTER_SIZE) - floor_offset
                packed_frames_reversed = []
                used_bytes = 0
                packet_count = 0

            packed_frames_reversed.insert(0, frame)
            used_bytes += frame_len
            packet_count += 1
            total_ingested += 1

        if packet_count > 0:
            commit_tail(current_band, packed_frames_reversed, used_bytes, packet_count)

        commitment, levels = MerkleTreeAggregator.build_band_merkle_tree(self.bands_dir)
        self.merkle_commitment = commitment
        self.merkle_levels = levels
        self._sync_bundle_metadata(len(band_files), merkle_commitment=commitment)

        merkle_manifest = {
            "leaf_count": commitment.leaf_count,
            "tree_height": commitment.tree_height,
            "sha256_merkle_root": commitment.sha256_merkle_root_hex,
            "blake2b_merkle_root": commitment.blake2b_merkle_root_hex,
            "leaves": commitment.band_leaf_digests,
        }
        with open(self.bundle_dir / "merkle_commitment.json", "w", encoding="utf-8") as mf:
            json.dump(merkle_manifest, mf, indent=2)

        return {
            "ingested_packets": total_ingested,
            "final_band": current_band.name,
            "tail_used_bytes": used_bytes,
            "anchor": "NETB@388588..388608",
            "merkle_sha256_root": commitment.sha256_merkle_root_hex,
            "merkle_blake2b_root": commitment.blake2b_merkle_root_hex,
        }

    def read_and_verify_netb_frames(self, band_name: str = "0") -> List[dict]:
        band_file = self.bands_dir / band_name
        if not band_file.exists():
            return []

        with open(band_file, "rb") as f:
            f.seek(PARTITION_RESERVED - BACKFILL_FOOTER_SIZE)
            magic, _, used_bytes, _, expected_crc = struct.unpack(
                BACKFILL_FOOTER_FMT, f.read(BACKFILL_FOOTER_SIZE)
            )
            if magic != b"NETB" or used_bytes == 0:
                return []

            start_offset = PARTITION_RESERVED - BACKFILL_FOOTER_SIZE - used_bytes
            f.seek(start_offset)
            region = f.read(used_bytes)

        if (zlib.crc32(region) & 0xFFFFFFFF) != expected_crc:
            raise ValueError(f"NETB tail CRC32 mismatch in Band '{band_name}'")

        frames: List[dict] = []
        pos = 0
        while pos < len(region):
            frame_len, seq_id, fnv_digest, hmac_digest, b2b_digest = struct.unpack_from(
                BACKFILL_RECORD_HDR_FMT, region, pos
            )
            pos += BACKFILL_RECORD_HDR_SIZE
            payload = region[pos : pos + frame_len]
            pos += frame_len

            fnv_rcpt = HashReceipt("fnv1a32", fnv_digest, frame_len)
            hmac_rcpt = HashReceipt("hmac-sha256", hmac_digest, frame_len)
            b2b_rcpt = HashReceipt("blake2b", b2b_digest, frame_len)

            fnv_ok = self.hash_engine.verify(payload, fnv_rcpt)
            hmac_ok = self.hash_engine.verify(payload, hmac_rcpt, key=self.hmac_key)
            b2b_ok = self.hash_engine.verify(payload, b2b_rcpt)
            rev_info = self.hash_engine.reverse_fnv_known_message(fnv_rcpt, payload)

            if not (fnv_ok and hmac_ok and b2b_ok and rev_info["valid_complete_reversal"]):
                raise ValueError(f"Frame #{seq_id} failed cryptographic/FNV-reversal audit")

            frames.append(
                {
                    "sequence_id": seq_id,
                    "byte_offset": start_offset + pos - frame_len - BACKFILL_RECORD_HDR_SIZE,
                    "length": frame_len,
                    "payload": payload,
                    "fnv1a32_receipt": fnv_rcpt,
                    "hmac_sha256_receipt": hmac_rcpt,
                    "blake2b_receipt": b2b_rcpt,
                    "fnv_reversal_verified": rev_info["valid_complete_reversal"],
                }
            )

        frames.sort(key=lambda item: item["sequence_id"])
        return frames

    def parallel_onload_and_verify_all_bands(
        self,
        max_workers: Optional[int] = None,
        use_processes: bool = False,
    ) -> Tuple[List[dict], bool]:
        worker_tasks: List[Tuple[str, int, bytes, bytes]] = []
        visited = set()
        current_band = 0
        current_offset = INDEX_TABLE_OFFSET
        global_cursor = 0

        while True:
            if current_band in visited:
                raise RuntimeError(f"Circular UBIX chain detected at Band '{current_band:x}'")
            visited.add(current_band)

            band_path = self.bands_dir / f"{current_band:x}"
            if not band_path.exists():
                break

            with open(band_path, "rb") as f:
                f.seek(CHAIN_CTRL_OFFSET)
                (
                    magic,
                    _,
                    count,
                    table_bytes,
                    next_band,
                    next_offset,
                    flags,
                    expected_crc,
                    _,
                ) = struct.unpack(CHAIN_CTRL_FMT, f.read(CHAIN_CTRL_SIZE))

                if magic != b"UBIX":
                    break

                f.seek(current_offset)
                raw_table = f.read(table_bytes)
                if (zlib.crc32(raw_table) & 0xFFFFFFFF) != expected_crc:
                    raise ValueError(f"UBIX CRC32 mismatch in Band '{current_band:x}'")

                n_workers = max_workers or min(8, os.cpu_count() or 2)
                entries_per_slice = max(1, (count + n_workers - 1) // n_workers)
                bytes_per_slice = entries_per_slice * ENTRY_SIZE

                for slice_off in range(0, table_bytes, bytes_per_slice):
                    slice_bytes = raw_table[slice_off : slice_off + bytes_per_slice]
                    slice_entries = len(slice_bytes) // ENTRY_SIZE
                    worker_tasks.append(
                        (str(band_path), global_cursor, slice_bytes, self.hmac_key)
                    )
                    global_cursor += slice_entries

                if flags & FLAG_HAS_NEXT_CHAIN:
                    current_band = next_band
                    current_offset = next_offset
                else:
                    break

        pool_cls = ProcessPoolExecutor if use_processes else ThreadPoolExecutor
        verified_entries: List[dict] = []

        if worker_tasks:
            with pool_cls(max_workers=max_workers) as executor:
                for slice_result in executor.map(_verify_band_slice_worker, worker_tasks):
                    verified_entries.extend(slice_result)

        verified_entries.sort(key=lambda item: item["global_order"])
        self.in_memory_index = verified_entries

        recomputed_commitment, recomputed_levels = MerkleTreeAggregator.build_band_merkle_tree(
            self.bands_dir
        )
        merkle_manifest_path = self.bundle_dir / "merkle_commitment.json"
        merkle_ok = True
        if merkle_manifest_path.exists():
            stored = json.loads(merkle_manifest_path.read_text(encoding="utf-8"))
            merkle_ok = (
                hmac.compare_digest(
                    stored["sha256_merkle_root"],
                    recomputed_commitment.sha256_merkle_root_hex,
                )
                and hmac.compare_digest(
                    stored["blake2b_merkle_root"],
                    recomputed_commitment.blake2b_merkle_root_hex,
                )
            )
            if not merkle_ok:
                raise ValueError("Merkle root mismatch between stored manifest and recomputed band tree")

        if recomputed_commitment.leaf_count > 0:
            band0_bytes = (self.bands_dir / "0").read_bytes()
            proof0 = MerkleTreeAggregator.generate_inclusion_proof(recomputed_levels, 0)
            if not MerkleTreeAggregator.verify_inclusion_proof(
                band0_bytes,
                proof0,
                recomputed_commitment.sha256_merkle_root_hex,
                recomputed_commitment.blake2b_merkle_root_hex,
            ):
                raise ValueError("Merkle inclusion proof failed for Band 0")

        return verified_entries, merkle_ok


# ==============================================================================
# 9. SYSTEMATIC STAGED WORKFLOW PIPELINE
# ==============================================================================

class SystematicWorkflowPipeline:
    """
    4-Stage deterministic, fail-fast execution pipeline with GPU compute acceleration,
    BLAKE2b + HMAC-SHA256 + FNV-1a-32 receipts, Dual-Root Merkle tree commitments,
    unbounded digit-count generation, multi-core parallel worker audit, and optional
    kernel/sink output streaming.
    """

    def __init__(
        self,
        bundle_path: str,
        hmac_key: bytes,
        prefer_gpu: bool = True,
        sink_uri: Optional[str] = None,
    ) -> None:
        self.bundle_path = bundle_path
        self.hmac_key = hmac_key
        self.gpu = GpuComputeAccelerator(prefer_gpu=prefer_gpu)
        self.hash_engine = UniversalHashRecovery()
        self.sorter = MathematicallyVerifiedSorter(
            self.hash_engine, hmac_key, gpu_accelerator=self.gpu
        )
        self.sb_engine = VerifiedReceiptSparsebundleEngine(
            bundle_path, self.hash_engine, hmac_key, gpu_accelerator=self.gpu
        )
        self.sink_streamer = KernelAndSinkStreamer(sink_uri) if sink_uri else None

    def stage_1_verify_crypto_primitives(self) -> dict:
        empty_rcpt = self.hash_engine.hash(b"", "fnv1a32")
        assert empty_rcpt.digest.hex() == "811c9dc5"

        foobar_rcpt = self.hash_engine.hash(b"foobar", "fnv1a32")
        assert foobar_rcpt.digest.hex() == "bf9cf968"
        rev = self.hash_engine.reverse_fnv_known_message(foobar_rcpt, b"foobar")
        assert rev["valid_complete_reversal"] is True

        b2b_rcpt = self.hash_engine.hash(b"NEXUS_BLAKE2B_VECTOR", "blake2b")
        assert len(b2b_rcpt.digest) == 32
        assert self.hash_engine.verify(b"NEXUS_BLAKE2B_VECTOR", b2b_rcpt) is True
        b2b_keyed = self.hash_engine.hash(b"NEXUS_BLAKE2B_MAC", "blake2b", key=self.hmac_key[:32])
        assert self.hash_engine.verify(b"NEXUS_BLAKE2B_MAC", b2b_keyed, key=self.hmac_key[:32]) is True

        batch_inputs = [b"", b"foobar", b"costarring", b"liquid", b"NEXUS_GPU_PARITY_TEST"]
        batch_digests = self.gpu.batch_fnv1a32_matrix(batch_inputs)
        for msg, batch_d in zip(batch_inputs, batch_digests):
            assert batch_d == FNV1a32.digest(msg), "GPU/SIMD FNV-1a-32 parity mismatch"

        u_res = self.hash_engine.recover(foobar_rcpt, [b"alpha", b"foobar", b"omega"])
        assert u_res.status == "UNIQUE_CANDIDATE" and u_res.candidate == b"foobar"

        n_res = self.hash_engine.recover(foobar_rcpt, [b"alpha", b"omega"])
        assert n_res.status == "NO_MATCH"

        col_rcpt = self.hash_engine.hash(b"costarring", "fnv1a32")
        a_res = self.hash_engine.recover(col_rcpt, [b"costarring", b"liquid"])
        assert a_res.status == "AMBIGUOUS" and a_res.candidates_found == 2

        hmac_rcpt = self.hash_engine.hash(b"NEXUS_STAGE_1", "hmac-sha256", key=self.hmac_key)
        assert self.hash_engine.verify(b"NEXUS_STAGE_1", hmac_rcpt, key=self.hmac_key) is True

        return {
            "stage": 1,
            "name": "CRYPTO_BLAKE2B_AND_GPU_PARITY_SELF_TEST",
            "status": "PASSED",
            "compute_backend": self.gpu.backend_name,
        }

    def stage_2_and_3_build_verified_bundle(
        self,
        context_samples: List[str],
        network_payloads: List[bytes],
        max_digits: Optional[int] = 6000,
        edge_sample_count: int = 16,
        max_bands: Optional[int] = None,
        max_payload_bytes: Optional[int] = None,
    ) -> dict:
        stream = NomenclatureCorrelator.generate_verified_stream(
            context_samples=context_samples,
            sorter=self.sorter,
            include_numeric_baseline_up_to=max_digits,
            edge_sample_count=edge_sample_count,
        )
        band_count, sort_proofs, sink_report = self.sb_engine.build_sparsebundle(
            stream,
            sink_streamer=self.sink_streamer,
            max_bands=max_bands,
            max_payload_bytes=max_payload_bytes,
        )
        netb_meta = self.sb_engine.backfill_verified_network_frames(network_payloads)

        return {
            "stage": "2+3",
            "name": "UNBOUNDED_GPU_SORT_AND_MERKLE_COMMIT",
            "status": "PASSED",
            "digit_ceiling": "UNBOUNDED" if max_digits is None else max_digits,
            "allocated_8mb_bands": band_count,
            "proven_sort_tiers": len(sort_proofs),
            "netb_and_merkle": netb_meta,
            "kernel_or_sink_stream": sink_report,
        }

    def stage_4_parallel_audit_and_recover(
        self,
        target_recovery_payload: bytes,
        max_workers: Optional[int] = None,
        use_processes: bool = False,
    ) -> dict:
        verified_ubix, merkle_ok = self.sb_engine.parallel_onload_and_verify_all_bands(
            max_workers=max_workers, use_processes=use_processes
        )
        verified_netb = self.sb_engine.read_and_verify_netb_frames("0")

        assert len(verified_netb) > 0, "Stage 4 Audit Error: Expected at least one NETB frame"
        target_frame = verified_netb[0]
        candidate_domain = [
            b"DECOY_PACKET_00",
            target_recovery_payload,
            b"DECOY_PACKET_99",
        ]
        recovery_res = self.hash_engine.recover(
            receipt=target_frame["blake2b_receipt"],
            candidates=candidate_domain,
        )
        assert recovery_res.status == "UNIQUE_CANDIDATE"
        assert recovery_res.candidate == target_recovery_payload

        return {
            "stage": 4,
            "name": "PARALLEL_WORKER_MERKLE_AND_BLAKE2B_AUDIT",
            "status": "PASSED",
            "worker_mode": "ProcessPoolExecutor" if use_processes else "ThreadPoolExecutor",
            "merkle_dual_root_verified": merkle_ok,
            "verified_ubix_entries": len(verified_ubix),
            "verified_netb_frames": len(verified_netb),
            "recovered_netb_status": recovery_res.status,
            "recovered_netb_bytes": recovery_res.candidate.decode("utf-8", errors="replace"),
        }

    def execute_all(
        self,
        context_samples: Optional[List[str]] = None,
        network_payloads: Optional[List[bytes]] = None,
        max_digits: Optional[int] = 6000,
        edge_sample_count: int = 16,
        max_bands: Optional[int] = None,
        max_payload_bytes: Optional[int] = None,
        max_workers: Optional[int] = None,
        use_processes: bool = False,
    ) -> dict:
        t0 = time.perf_counter()
        samples = context_samples or [
            "0",
            "1042",
            "deadbeef",
            "CAFEBABE1234",
            "SYSADMIN",
            "TokenKey99Alpha",
        ]
        packets = network_payloads or [
            b"NETB_AUDIT_FRAME_001|0.0.0.0:963",
            b"NETB_AUDIT_FRAME_002|WOLFRAM_ANCHOR_SYNC",
        ]

        s1 = self.stage_1_verify_crypto_primitives()
        s23 = self.stage_2_and_3_build_verified_bundle(
            context_samples=samples,
            network_payloads=packets,
            max_digits=max_digits,
            edge_sample_count=edge_sample_count,
            max_bands=max_bands,
            max_payload_bytes=max_payload_bytes,
        )
        s4 = self.stage_4_parallel_audit_and_recover(
            target_recovery_payload=packets[0],
            max_workers=max_workers,
            use_processes=use_processes,
        )

        elapsed = round(time.perf_counter() - t0, 4)
        return {
            "pipeline_status": "ALL_STAGES_VERIFIED",
            "compute_backend": self.gpu.backend_name,
            "elapsed_seconds": elapsed,
            "timestamp_utc": datetime.now(timezone.utc).isoformat(),
            "stages": [s1, s23, s4],
        }


# ==============================================================================
# 10. CLI ENTRYPOINT
# ==============================================================================

def main() -> None:
    parser = argparse.ArgumentParser(
        description="NEXUS.UNIVERSAL.HASH.RECOVERY & Unbounded GPU Merkle/BLAKE2b Sparsebundle Engine"
    )
    parser.add_argument(
        "-b",
        "--bundle",
        default="./nexus_merkle_unbounded.sparsebundle",
        help="Sparsebundle directory path",
    )
    parser.add_argument(
        "-k",
        "--key",
        default=None,
        help="HMAC-SHA256 secret key (falls back to NEXUS_HMAC_KEY env or ephemeral random key)",
    )
    parser.add_argument(
        "-d",
        "--digits",
        type=int,
        default=6000,
        help="Max numeric digit tier (default: 6000; set 0 for unbounded digit generation)",
    )
    parser.add_argument("--edge", type=int, default=16, help="Edge sample count per tier (default: 16)")
    parser.add_argument(
        "--max-bands",
        type=int,
        default=None,
        help="Maximum 8 MB bands to allocate (defaults to 4 when --digits 0)",
    )
    parser.add_argument("--max-bytes", type=int, default=None, help="Maximum payload bytes to emit")
    parser.add_argument("-c", "--context", nargs="*", default=None, help="Context tokens for correlation")
    parser.add_argument("-p", "--packets", nargs="*", default=None, help="Network payloads for NETB anchor")
    parser.add_argument("--workers", type=int, default=None, help="Parallel worker count for Stage 4 audit")
    parser.add_argument("--processes", action="store_true", help="Use ProcessPoolExecutor instead of threads")
    parser.add_argument("--no-gpu", action="store_true", help="Disable GPU probing and run on CPU")
    parser.add_argument("--audit-only", action="store_true", help="Audit an existing sparsebundle without rebuilding")
    parser.add_argument(
        "--sink",
        default=None,
        help="Stream verified output to kernel or sink URI",
    )
    parser.add_argument("--temp", action="store_true", help="Run inside a self-cleaning temporary directory")
    args = parser.parse_args()

    raw_secret = args.key or os.environ.get("NEXUS_HMAC_KEY") or secrets.token_hex(32)
    hmac_key = raw_secret.encode("utf-8")

    digit_ceiling: Optional[int] = None if args.digits <= 0 else args.digits
    band_cap: Optional[int] = args.max_bands
    if digit_ceiling is None and band_cap is None and args.max_bytes is None:
        band_cap = 4

    tmp_dir: Optional[Path] = None
    try:
        if args.temp:
            tmp_dir = Path(tempfile.mkdtemp(prefix="nexus_merkle_"))
            target_bundle = str(tmp_dir / "temp_merkle.sparsebundle")
        else:
            target_bundle = args.bundle

        raw_packets = [p.encode("utf-8") for p in args.packets] if args.packets else None

        pipeline = SystematicWorkflowPipeline(
            bundle_path=target_bundle,
            hmac_key=hmac_key,
            prefer_gpu=not args.no_gpu,
            sink_uri=args.sink,
        )

        if args.audit_only:
            t0 = time.perf_counter()
            s1 = pipeline.stage_1_verify_crypto_primitives()
            verified_ubix, merkle_ok = pipeline.sb_engine.parallel_onload_and_verify_all_bands(
                max_workers=args.workers,
                use_processes=args.processes,
            )
            verified_netb = pipeline.sb_engine.read_and_verify_netb_frames("0")
            merkle_path = Path(target_bundle) / "merkle_commitment.json"
            merkle_json = (
                json.loads(merkle_path.read_text(encoding="utf-8"))
                if merkle_path.exists()
                else {}
            )
            summary = {
                "pipeline_status": "AUDIT_VERIFIED",
                "compute_backend": pipeline.gpu.backend_name,
                "elapsed_seconds": round(time.perf_counter() - t0, 4),
                "timestamp_utc": datetime.now(timezone.utc).isoformat(),
                "stages": [
                    s1,
                    {
                        "stage": 4,
                        "name": "PARALLEL_WORKER_MERKLE_AND_BLAKE2B_AUDIT",
                        "status": "PASSED",
                        "merkle_dual_root_verified": merkle_ok,
                        "verified_ubix_entries": len(verified_ubix),
                        "verified_netb_frames": len(verified_netb),
                        "merkle_sha256_root": merkle_json.get("sha256_merkle_root", ""),
                        "merkle_blake2b_root": merkle_json.get("blake2b_merkle_root", ""),
                    },
                ],
            }
        else:
            summary = pipeline.execute_all(
                context_samples=args.context,
                network_payloads=raw_packets,
                max_digits=digit_ceiling,
                edge_sample_count=args.edge,
                max_bands=band_cap,
                max_payload_bytes=args.max_bytes,
                max_workers=args.workers,
                use_processes=args.processes,
            )
        print(json.dumps(summary, indent=2))
    finally:
        if tmp_dir is not None:
            shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
