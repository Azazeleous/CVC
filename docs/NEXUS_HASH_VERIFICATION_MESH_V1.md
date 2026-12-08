# NEXUS Mesh Adapter — Hash and Merkle Verification v1

**Role:** computational integrity and receipt-verification contributor. CVC is not a cryptocurrency miner or wallet recovery authority.

## Existing engine boundary

`python/nexus_hash_recovery.py` exposes forward FNV-1a-32, HMAC-SHA256, and BLAKE2b hashing, constant-time digest comparison, Merkle aggregation, and bounded candidate classification. Its FNV-1a state reversal is valid only when the input bytes are known. It does not invert general SHA-256, HMAC-SHA256, or BLAKE2b.

## Mesh event

CVC may publish `crypto.verification.result` with algorithm ID, input digest, output digest, verification method, verifier revision, and an explicit result state. Raw inputs, secrets, private keys, seed phrases, HMAC keys, and credentials must remain outside the mesh event.

A matching digest is evidence about the supplied bytes only. It does not establish wallet ownership, access rights, transaction validity, or the recoverability of an unrelated asset.

## Relationship to mining

CVC can independently check a receipt's canonical serialization or Merkle inclusion proof when supplied with the exact public receipt bytes and verifier contract. It must not relabel FNV fingerprints as cryptographic authentication or treat a hash match as a mined block.

## Governance

- Unknown or ambiguous candidates remain `UNRESOLVED`.
- Verification requires exact algorithm identity and pinned input bytes.
- Independent replay is separate from worker-reported computation.
- Promotion follows ADAM: Observe → Propose → Validate → Promote.
- No wallet unlocking, secret derivation, signing, or transfer is introduced.

## Activation

This is an adapter contract. A signed verifier identity, pinned test vectors, and a durable receipt sink are required before CVC results can contribute to a trusted ADAM gate.
