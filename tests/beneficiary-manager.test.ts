import { describe, expect, it, beforeEach } from "vitest";
import { Cl } from "@stacks/transactions";

const accounts = simnet.getAccounts();
const deployer = accounts.get("deployer")!;
const wallet1 = accounts.get("wallet_1")!;
const wallet2 = accounts.get("wallet_2")!;
const wallet3 = accounts.get("wallet_3")!;
const wallet4 = accounts.get("wallet_4")!;

const contractName = "beneficiary-manager";

// Error codes
const ERR_NOT_AUTHORIZED = Cl.uint(200);
const ERR_BENEFICIARY_NOT_FOUND = Cl.uint(201);
const ERR_BENEFICIARY_ALREADY_EXISTS = Cl.uint(202);
const ERR_INVALID_ALLOCATION = Cl.uint(203);
const ERR_TOTAL_ALLOCATION_EXCEEDS_100 = Cl.uint(204);
const ERR_NO_BENEFICIARIES = Cl.uint(205);
const ERR_WILL_NOT_FOUND = Cl.uint(206);
const ERR_BENEFICIARY_LIMIT_REACHED = Cl.uint(207);

// Test constants
const TEST_WILL_ID = 1;

describe("Beneficiary Manager Contract - Core Functionality", () => {
  it("ensures simnet is initialized correctly", () => {
    expect(simnet.blockHeight).toBeDefined();
    expect(simnet.blockHeight).toBeGreaterThan(0);
  });

  it("initializes with zero beneficiaries for new will", () => {
    const { result } = simnet.callReadOnlyFn(
      contractName,
      "get-beneficiary-count",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );
    expect(result).toBeUint(0);
  });

  it("initializes with zero total allocation for new will", () => {
    const { result } = simnet.callReadOnlyFn(
      contractName,
      "get-total-allocation",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );
    expect(result).toBeUint(0);
  });
});

describe("Beneficiary Manager Contract - Adding Beneficiaries", () => {
  it("successfully adds a beneficiary", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [
        Cl.uint(TEST_WILL_ID),
        Cl.principal(wallet2),
        Cl.uint(50),
        Cl.stringUtf8("Primary beneficiary"),
      ],
      wallet1
    );

    expect(result).toBeOk(Cl.bool(true));

    // Verify count increased
    const countResult = simnet.callReadOnlyFn(
      contractName,
      "get-beneficiary-count",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );
    expect(countResult.result).toBeUint(1);
  });

  it("retrieves beneficiary details correctly", () => {
    simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [
        Cl.uint(TEST_WILL_ID),
        Cl.principal(wallet2),
        Cl.uint(60),
        Cl.stringUtf8("Test beneficiary"),
      ],
      wallet1
    );

    const { result } = simnet.callReadOnlyFn(
      contractName,
      "get-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2)],
      wallet1
    );

    expect(result).toBeSome(
      Cl.tuple({
        "allocation-percentage": Cl.uint(60),
        "added-at": Cl.uint(simnet.blockHeight),
        "updated-at": Cl.uint(simnet.blockHeight),
        verified: Cl.bool(false),
        metadata: Cl.stringUtf8("Test beneficiary"),
      })
    );
  });

  it("updates total allocation correctly", () => {
    simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [
        Cl.uint(TEST_WILL_ID),
        Cl.principal(wallet2),
        Cl.uint(40),
        Cl.stringUtf8("First"),
      ],
      wallet1
    );

    const { result } = simnet.callReadOnlyFn(
      contractName,
      "get-total-allocation",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );

    expect(result).toBeUint(40);
  });

  it("adds multiple beneficiaries correctly", () => {
    simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2), Cl.uint(30), Cl.stringUtf8("First")],
      wallet1
    );

    simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet3), Cl.uint(40), Cl.stringUtf8("Second")],
      wallet1
    );

    simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet4), Cl.uint(30), Cl.stringUtf8("Third")],
      wallet1
    );

    const countResult = simnet.callReadOnlyFn(
      contractName,
      "get-beneficiary-count",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );
    expect(countResult.result).toBeUint(3);

    const totalResult = simnet.callReadOnlyFn(
      contractName,
      "get-total-allocation",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );
    expect(totalResult.result).toBeUint(100);
  });

  it("prevents adding duplicate beneficiary", () => {
    simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2), Cl.uint(50), Cl.stringUtf8("First")],
      wallet1
    );

    const { result } = simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2), Cl.uint(30), Cl.stringUtf8("Duplicate")],
      wallet1
    );

    expect(result).toBeErr(ERR_BENEFICIARY_ALREADY_EXISTS);
  });

  it("prevents exceeding 100% total allocation", () => {
    simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2), Cl.uint(70), Cl.stringUtf8("First")],
      wallet1
    );

    const { result } = simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet3), Cl.uint(40), Cl.stringUtf8("Second")],
      wallet1
    );

    expect(result).toBeErr(ERR_TOTAL_ALLOCATION_EXCEEDS_100);
  });

  it("prevents invalid allocation percentage (zero)", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2), Cl.uint(0), Cl.stringUtf8("Invalid")],
      wallet1
    );

    expect(result).toBeErr(ERR_INVALID_ALLOCATION);
  });

  it("prevents invalid allocation percentage (>100)", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2), Cl.uint(101), Cl.stringUtf8("Invalid")],
      wallet1
    );

    expect(result).toBeErr(ERR_INVALID_ALLOCATION);
  });
});

describe("Beneficiary Manager Contract - Updating Beneficiaries", () => {
  beforeEach(() => {
    simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2), Cl.uint(50), Cl.stringUtf8("Original")],
      wallet1
    );
  });

  it("updates beneficiary allocation successfully", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "update-beneficiary-allocation",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2), Cl.uint(70)],
      wallet1
    );

    expect(result).toBeOk(Cl.bool(true));

    const totalResult = simnet.callReadOnlyFn(
      contractName,
      "get-total-allocation",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );
    expect(totalResult.result).toBeUint(70);
  });

  it("prevents update exceeding 100% allocation", () => {
    simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet3), Cl.uint(40), Cl.stringUtf8("Second")],
      wallet1
    );

    const { result } = simnet.callPublicFn(
      contractName,
      "update-beneficiary-allocation",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2), Cl.uint(80)],
      wallet1
    );

    expect(result).toBeErr(ERR_TOTAL_ALLOCATION_EXCEEDS_100);
  });

  it("prevents updating non-existent beneficiary", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "update-beneficiary-allocation",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet4), Cl.uint(30)],
      wallet1
    );

    expect(result).toBeErr(ERR_BENEFICIARY_NOT_FOUND);
  });
});

describe("Beneficiary Manager Contract - Removing Beneficiaries", () => {
  beforeEach(() => {
    simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2), Cl.uint(50), Cl.stringUtf8("First")],
      wallet1
    );

    simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet3), Cl.uint(30), Cl.stringUtf8("Second")],
      wallet1
    );
  });

  it("removes beneficiary successfully", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "remove-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2)],
      wallet1
    );

    expect(result).toBeOk(Cl.bool(true));

    const countResult = simnet.callReadOnlyFn(
      contractName,
      "get-beneficiary-count",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );
    expect(countResult.result).toBeUint(1);
  });

  it("updates total allocation after removal", () => {
    simnet.callPublicFn(
      contractName,
      "remove-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2)],
      wallet1
    );

    const totalResult = simnet.callReadOnlyFn(
      contractName,
      "get-total-allocation",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );
    expect(totalResult.result).toBeUint(30);
  });

  it("prevents removing non-existent beneficiary", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "remove-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet4)],
      wallet1
    );

    expect(result).toBeErr(ERR_BENEFICIARY_NOT_FOUND);
  });
});

describe("Beneficiary Manager Contract - Verification", () => {
  beforeEach(() => {
    simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2), Cl.uint(100), Cl.stringUtf8("Test")],
      wallet1
    );
  });

  it("marks beneficiary as verified", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "verify-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2)],
      wallet1
    );

    expect(result).toBeOk(Cl.bool(true));
  });

  it("checks verification status correctly", () => {
    // Before verification
    const result1 = simnet.callReadOnlyFn(
      contractName,
      "is-beneficiary-verified",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2)],
      wallet1
    );
    expect(result1.result).toBeOk(Cl.bool(false));

    // Verify beneficiary
    simnet.callPublicFn(
      contractName,
      "verify-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2)],
      wallet1
    );

    // After verification
    const result2 = simnet.callReadOnlyFn(
      contractName,
      "is-beneficiary-verified",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2)],
      wallet1
    );
    expect(result2.result).toBeOk(Cl.bool(true));
  });

  it("prevents verifying non-existent beneficiary", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "verify-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet4)],
      wallet1
    );

    expect(result).toBeErr(ERR_BENEFICIARY_NOT_FOUND);
  });
});

describe("Beneficiary Manager Contract - Distribution Records", () => {
  beforeEach(() => {
    simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2), Cl.uint(100), Cl.stringUtf8("Sole")],
      wallet1
    );
  });

  it("records distribution successfully", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "record-distribution",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2), Cl.uint(1000000)],
      wallet1
    );

    expect(result).toBeOk(Cl.bool(true));
  });

  it("retrieves distribution record correctly", () => {
    simnet.callPublicFn(
      contractName,
      "record-distribution",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2), Cl.uint(500000)],
      wallet1
    );

    const { result } = simnet.callReadOnlyFn(
      contractName,
      "get-distribution-record",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2)],
      wallet1
    );

    expect(result).toBeSome(
      Cl.tuple({
        distributed: Cl.bool(true),
        "distributed-at": Cl.some(Cl.uint(simnet.blockHeight)),
        amount: Cl.uint(500000),
      })
    );
  });

  it("prevents recording distribution for non-existent beneficiary", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "record-distribution",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet4), Cl.uint(100000)],
      wallet1
    );

    expect(result).toBeErr(ERR_BENEFICIARY_NOT_FOUND);
  });
});

describe("Beneficiary Manager Contract - Read-Only Functions", () => {
  beforeEach(() => {
    simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2), Cl.uint(60), Cl.stringUtf8("First")],
      wallet1
    );

    simnet.callPublicFn(
      contractName,
      "add-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet3), Cl.uint(40), Cl.stringUtf8("Second")],
      wallet1
    );
  });

  it("retrieves beneficiary by index", () => {
    const result1 = simnet.callReadOnlyFn(
      contractName,
      "get-beneficiary-by-index",
      [Cl.uint(TEST_WILL_ID), Cl.uint(0)],
      wallet1
    );

    expect(result1.result).toBeSome(
      Cl.tuple({
        beneficiary: Cl.principal(wallet2),
      })
    );

    const result2 = simnet.callReadOnlyFn(
      contractName,
      "get-beneficiary-by-index",
      [Cl.uint(TEST_WILL_ID), Cl.uint(1)],
      wallet1
    );

    expect(result2.result).toBeSome(
      Cl.tuple({
        beneficiary: Cl.principal(wallet3),
      })
    );
  });

  it("checks if beneficiary exists", () => {
    const result1 = simnet.callReadOnlyFn(
      contractName,
      "is-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet2)],
      wallet1
    );
    expect(result1.result).toBeBool(true);

    const result2 = simnet.callReadOnlyFn(
      contractName,
      "is-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet4)],
      wallet1
    );
    expect(result2.result).toBeBool(false);
  });

  it("validates allocation is complete (100%)", () => {
    const { result } = simnet.callReadOnlyFn(
      contractName,
      "validate-allocation-complete",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );

    expect(result).toBeOk(Cl.bool(true));
  });

  it("validates allocation is not complete (<100%)", () => {
    // Remove one beneficiary to make total < 100%
    simnet.callPublicFn(
      contractName,
      "remove-beneficiary",
      [Cl.uint(TEST_WILL_ID), Cl.principal(wallet3)],
      wallet1
    );

    const { result } = simnet.callReadOnlyFn(
      contractName,
      "validate-allocation-complete",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );

    expect(result).toBeOk(Cl.bool(false));
  });
});
