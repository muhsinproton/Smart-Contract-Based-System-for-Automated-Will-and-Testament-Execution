import { describe, expect, it, beforeEach } from "vitest";
import { Cl } from "@stacks/transactions";

const accounts = simnet.getAccounts();
const deployer = accounts.get("deployer")!;
const wallet1 = accounts.get("wallet_1")!;
const wallet2 = accounts.get("wallet_2")!;
const wallet3 = accounts.get("wallet_3")!;

const contractName = "will-registry";

// Error codes
const ERR_NOT_AUTHORIZED = Cl.uint(100);
const ERR_WILL_NOT_FOUND = Cl.uint(101);
const ERR_WILL_ALREADY_EXISTS = Cl.uint(102);
const ERR_WILL_ALREADY_EXECUTED = Cl.uint(103);
const ERR_WILL_ALREADY_REVOKED = Cl.uint(104);
const ERR_INVALID_EXECUTION_TIME = Cl.uint(105);
const ERR_INVALID_STATUS = Cl.uint(106);

// Status constants
const STATUS_ACTIVE = 1;
const STATUS_EXECUTED = 2;
const STATUS_REVOKED = 3;

describe("Will Registry Contract - Core Functionality", () => {
  it("ensures simnet is initialized correctly", () => {
    expect(simnet.blockHeight).toBeDefined();
    expect(simnet.blockHeight).toBeGreaterThan(0);
  });

  it("initializes with zero will count", () => {
    const { result } = simnet.callReadOnlyFn(
      contractName,
      "get-will-count",
      [],
      wallet1
    );
    expect(result).toBeUint(0);
  });
});

describe("Will Registry Contract - Will Creation", () => {
  it("successfully creates a new will", () => {
    const executionTime = simnet.blockHeight + 100;
    const metadataUri = "ipfs://QmTest123";

    const { result } = simnet.callPublicFn(
      contractName,
      "create-will",
      [Cl.uint(executionTime), Cl.stringUtf8(metadataUri)],
      wallet1
    );

    expect(result).toBeOk(Cl.uint(1));

    // Verify will count increased
    const countResult = simnet.callReadOnlyFn(
      contractName,
      "get-will-count",
      [],
      wallet1
    );
    expect(countResult.result).toBeUint(1);
  });

  it("retrieves created will details correctly", () => {
    const executionTime = simnet.blockHeight + 100;
    const metadataUri = "ipfs://QmTest456";

    simnet.callPublicFn(
      contractName,
      "create-will",
      [Cl.uint(executionTime), Cl.stringUtf8(metadataUri)],
      wallet1
    );

    const { result } = simnet.callReadOnlyFn(
      contractName,
      "get-will",
      [Cl.uint(1)],
      wallet1
    );

    expect(result).toBeSome(
      Cl.tuple({
        testator: Cl.principal(wallet1),
        "created-at": Cl.uint(simnet.blockHeight),
        "updated-at": Cl.uint(simnet.blockHeight),
        "execution-time": Cl.uint(executionTime),
        status: Cl.uint(STATUS_ACTIVE),
        "metadata-uri": Cl.stringUtf8(metadataUri),
        "asset-vault-contract": Cl.none(),
      })
    );
  });

  it("prevents creating multiple wills for the same testator", () => {
    const executionTime = simnet.blockHeight + 100;
    const metadataUri = "ipfs://QmTest789";

    // First will creation should succeed
    const firstResult = simnet.callPublicFn(
      contractName,
      "create-will",
      [Cl.uint(executionTime), Cl.stringUtf8(metadataUri)],
      wallet1
    );
    expect(firstResult.result).toBeOk(Cl.uint(1));

    // Second attempt should fail
    const secondResult = simnet.callPublicFn(
      contractName,
      "create-will",
      [Cl.uint(executionTime + 100), Cl.stringUtf8(metadataUri)],
      wallet1
    );
    expect(secondResult.result).toBeErr(ERR_WILL_ALREADY_EXISTS);
  });

  it("rejects will creation with past execution time", () => {
    const pastExecutionTime = 1; // Block 1 is definitely in the past
    const metadataUri = "ipfs://QmPast";

    const { result } = simnet.callPublicFn(
      contractName,
      "create-will",
      [Cl.uint(pastExecutionTime), Cl.stringUtf8(metadataUri)],
      wallet1
    );

    expect(result).toBeErr(ERR_INVALID_EXECUTION_TIME);
  });

  it("allows different testators to create their own wills", () => {
    const executionTime = simnet.blockHeight + 100;

    const result1 = simnet.callPublicFn(
      contractName,
      "create-will",
      [Cl.uint(executionTime), Cl.stringUtf8("ipfs://Wallet1")],
      wallet1
    );
    expect(result1.result).toBeOk(Cl.uint(1));

    const result2 = simnet.callPublicFn(
      contractName,
      "create-will",
      [Cl.uint(executionTime), Cl.stringUtf8("ipfs://Wallet2")],
      wallet2
    );
    expect(result2.result).toBeOk(Cl.uint(2));
  });
});

describe("Will Registry Contract - Will Updates", () => {
  beforeEach(() => {
    // Create a will for testing updates
    const executionTime = simnet.blockHeight + 100;
    simnet.callPublicFn(
      contractName,
      "create-will",
      [Cl.uint(executionTime), Cl.stringUtf8("ipfs://Original")],
      wallet1
    );
  });

  it("allows testator to update will metadata", () => {
    const newMetadata = "ipfs://Updated123";

    const { result } = simnet.callPublicFn(
      contractName,
      "update-will-metadata",
      [Cl.uint(1), Cl.stringUtf8(newMetadata)],
      wallet1
    );

    expect(result).toBeOk(Cl.bool(true));

    // Verify metadata was updated
    const willData = simnet.callReadOnlyFn(
      contractName,
      "get-will",
      [Cl.uint(1)],
      wallet1
    );

    expect(willData.result).toBeSome(
      Cl.tuple({
        testator: Cl.principal(wallet1),
        "created-at": Cl.uint(simnet.blockHeight - 1),
        "updated-at": Cl.uint(simnet.blockHeight),
        "execution-time": Cl.uint(simnet.blockHeight + 98),
        status: Cl.uint(STATUS_ACTIVE),
        "metadata-uri": Cl.stringUtf8(newMetadata),
        "asset-vault-contract": Cl.none(),
      })
    );
  });

  it("prevents non-testator from updating metadata", () => {
    const newMetadata = "ipfs://Unauthorized";

    const { result } = simnet.callPublicFn(
      contractName,
      "update-will-metadata",
      [Cl.uint(1), Cl.stringUtf8(newMetadata)],
      wallet2
    );

    expect(result).toBeErr(ERR_NOT_AUTHORIZED);
  });

  it("allows testator to update execution time", () => {
    const newExecutionTime = simnet.blockHeight + 200;

    const { result } = simnet.callPublicFn(
      contractName,
      "update-execution-time",
      [Cl.uint(1), Cl.uint(newExecutionTime)],
      wallet1
    );

    expect(result).toBeOk(Cl.bool(true));
  });

  it("rejects execution time update to past time", () => {
    const pastTime = 1; // Block 1 is definitely in the past

    const { result } = simnet.callPublicFn(
      contractName,
      "update-execution-time",
      [Cl.uint(1), Cl.uint(pastTime)],
      wallet1
    );

    expect(result).toBeErr(ERR_INVALID_EXECUTION_TIME);
  });

  it("allows linking asset vault contract", () => {
    const vaultPrincipal = wallet3;

    const { result } = simnet.callPublicFn(
      contractName,
      "link-asset-vault",
      [Cl.uint(1), Cl.principal(vaultPrincipal)],
      wallet1
    );

    expect(result).toBeOk(Cl.bool(true));

    // Verify vault was linked
    const willData = simnet.callReadOnlyFn(
      contractName,
      "get-will",
      [Cl.uint(1)],
      wallet1
    );

    expect(willData.result).toBeSome(
      Cl.tuple({
        testator: Cl.principal(wallet1),
        "created-at": Cl.uint(simnet.blockHeight - 1),
        "updated-at": Cl.uint(simnet.blockHeight),
        "execution-time": Cl.uint(simnet.blockHeight + 98),
        status: Cl.uint(STATUS_ACTIVE),
        "metadata-uri": Cl.stringUtf8("ipfs://Original"),
        "asset-vault-contract": Cl.some(Cl.principal(vaultPrincipal)),
      })
    );
  });

  it("prevents non-testator from linking vault", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "link-asset-vault",
      [Cl.uint(1), Cl.principal(wallet3)],
      wallet2
    );

    expect(result).toBeErr(ERR_NOT_AUTHORIZED);
  });
});

describe("Will Registry Contract - Will Revocation", () => {
  beforeEach(() => {
    const executionTime = simnet.blockHeight + 100;
    simnet.callPublicFn(
      contractName,
      "create-will",
      [Cl.uint(executionTime), Cl.stringUtf8("ipfs://Revoke")],
      wallet1
    );
  });

  it("allows testator to revoke will", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "revoke-will",
      [Cl.uint(1)],
      wallet1
    );

    expect(result).toBeOk(Cl.bool(true));

    // Verify status changed to revoked
    const willData = simnet.callReadOnlyFn(
      contractName,
      "get-will",
      [Cl.uint(1)],
      wallet1
    );

    expect(willData.result).toBeSome(
      Cl.tuple({
        testator: Cl.principal(wallet1),
        "created-at": Cl.uint(simnet.blockHeight - 1),
        "updated-at": Cl.uint(simnet.blockHeight),
        "execution-time": Cl.uint(simnet.blockHeight + 98),
        status: Cl.uint(STATUS_REVOKED),
        "metadata-uri": Cl.stringUtf8("ipfs://Revoke"),
        "asset-vault-contract": Cl.none(),
      })
    );
  });

  it("prevents non-testator from revoking will", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "revoke-will",
      [Cl.uint(1)],
      wallet2
    );

    expect(result).toBeErr(ERR_NOT_AUTHORIZED);
  });

  it("creates execution log on revocation", () => {
    simnet.callPublicFn(contractName, "revoke-will", [Cl.uint(1)], wallet1);

    const { result } = simnet.callReadOnlyFn(
      contractName,
      "get-execution-log",
      [Cl.uint(1)],
      wallet1
    );

    expect(result).toBeSome(
      Cl.tuple({
        "executed-at": Cl.uint(simnet.blockHeight),
        executor: Cl.principal(wallet1),
        "final-status": Cl.uint(STATUS_REVOKED),
      })
    );
  });

  it("prevents updating revoked will", () => {
    simnet.callPublicFn(contractName, "revoke-will", [Cl.uint(1)], wallet1);

    const { result } = simnet.callPublicFn(
      contractName,
      "update-will-metadata",
      [Cl.uint(1), Cl.stringUtf8("ipfs://ShouldFail")],
      wallet1
    );

    expect(result).toBeErr(ERR_INVALID_STATUS);
  });
});

describe("Will Registry Contract - Will Execution", () => {
  beforeEach(() => {
    const executionTime = simnet.blockHeight + 5;
    simnet.callPublicFn(
      contractName,
      "create-will",
      [Cl.uint(executionTime), Cl.stringUtf8("ipfs://Execute")],
      wallet1
    );
  });

  it("marks will as executed", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "mark-as-executed",
      [Cl.uint(1), Cl.principal(wallet2)],
      wallet1
    );

    expect(result).toBeOk(Cl.bool(true));

    // Verify status changed
    const willData = simnet.callReadOnlyFn(
      contractName,
      "get-will",
      [Cl.uint(1)],
      wallet1
    );

    expect(willData.result).toBeSome(
      Cl.tuple({
        testator: Cl.principal(wallet1),
        "created-at": Cl.uint(simnet.blockHeight - 1),
        "updated-at": Cl.uint(simnet.blockHeight),
        "execution-time": Cl.uint(simnet.blockHeight + 3),
        status: Cl.uint(STATUS_EXECUTED),
        "metadata-uri": Cl.stringUtf8("ipfs://Execute"),
        "asset-vault-contract": Cl.none(),
      })
    );
  });

  it("creates execution log with executor details", () => {
    simnet.callPublicFn(
      contractName,
      "mark-as-executed",
      [Cl.uint(1), Cl.principal(wallet2)],
      wallet1
    );

    const { result } = simnet.callReadOnlyFn(
      contractName,
      "get-execution-log",
      [Cl.uint(1)],
      wallet1
    );

    expect(result).toBeSome(
      Cl.tuple({
        "executed-at": Cl.uint(simnet.blockHeight),
        executor: Cl.principal(wallet2),
        "final-status": Cl.uint(STATUS_EXECUTED),
      })
    );
  });

  it("prevents double execution", () => {
    simnet.callPublicFn(
      contractName,
      "mark-as-executed",
      [Cl.uint(1), Cl.principal(wallet2)],
      wallet1
    );

    const { result } = simnet.callPublicFn(
      contractName,
      "mark-as-executed",
      [Cl.uint(1), Cl.principal(wallet2)],
      wallet1
    );

    expect(result).toBeErr(ERR_WILL_ALREADY_EXECUTED);
  });
});

describe("Will Registry Contract - Read-Only Functions", () => {
  beforeEach(() => {
    const executionTime = simnet.blockHeight + 100;
    simnet.callPublicFn(
      contractName,
      "create-will",
      [Cl.uint(executionTime), Cl.stringUtf8("ipfs://ReadOnly")],
      wallet1
    );
  });

  it("retrieves will by testator", () => {
    const { result } = simnet.callReadOnlyFn(
      contractName,
      "get-will-by-testator",
      [Cl.principal(wallet1)],
      wallet1
    );

    expect(result).toBeSome(
      Cl.tuple({
        "will-id": Cl.uint(1),
      })
    );
  });

  it("returns none for non-existent will", () => {
    const { result } = simnet.callReadOnlyFn(
      contractName,
      "get-will",
      [Cl.uint(999)],
      wallet1
    );

    expect(result).toBeNone();
  });

  it("verifies testator ownership correctly", () => {
    const { result } = simnet.callReadOnlyFn(
      contractName,
      "verify-testator",
      [Cl.uint(1), Cl.principal(wallet1)],
      wallet1
    );

    expect(result).toBeOk(Cl.bool(true));
  });

  it("returns false for incorrect testator", () => {
    const { result } = simnet.callReadOnlyFn(
      contractName,
      "verify-testator",
      [Cl.uint(1), Cl.principal(wallet2)],
      wallet1
    );

    expect(result).toBeOk(Cl.bool(false));
  });

  it("checks if will is executable based on time", () => {
    // Will is not yet executable
    const result1 = simnet.callReadOnlyFn(
      contractName,
      "is-will-executable",
      [Cl.uint(1)],
      wallet1
    );

    expect(result1.result).toBeOk(Cl.bool(false));

    // Mine blocks to reach execution time
    simnet.mineEmptyBlocks(101);

    const result2 = simnet.callReadOnlyFn(
      contractName,
      "is-will-executable",
      [Cl.uint(1)],
      wallet1
    );

    expect(result2.result).toBeOk(Cl.bool(true));
  });

  it("returns error for non-existent will in is-will-executable", () => {
    const { result } = simnet.callReadOnlyFn(
      contractName,
      "is-will-executable",
      [Cl.uint(999)],
      wallet1
    );

    expect(result).toBeErr(ERR_WILL_NOT_FOUND);
  });
});
