import { describe, expect, it } from "vitest";
import { Cl } from "@stacks/transactions";

const accounts = simnet.getAccounts();
const wallet1 = accounts.get("wallet_1")!;
const wallet2 = accounts.get("wallet_2")!;

const contractName = "asset-vault";

const ERR_VAULT_NOT_FOUND = Cl.uint(301);
const ERR_VAULT_ALREADY_EXISTS = Cl.uint(302);
const ERR_NOT_AUTHORIZED = Cl.uint(300);
const ERR_VAULT_LOCKED = Cl.uint(304);

const TEST_WILL_ID = 1;
const DEPOSIT_AMOUNT = 1000000;

describe("Asset Vault Contract", () => {
  it("creates vault successfully", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "create-vault",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );
    expect(result).toBeOk(Cl.bool(true));
  });

  it("deposits STX to vault", () => {
    simnet.callPublicFn(contractName, "create-vault", [Cl.uint(TEST_WILL_ID)], wallet1);

    const { result } = simnet.callPublicFn(
      contractName,
      "deposit",
      [Cl.uint(TEST_WILL_ID), Cl.uint(DEPOSIT_AMOUNT)],
      wallet1
    );
    expect(result).toBeOk(Cl.bool(true));
  });

  it("locks vault successfully", () => {
    simnet.callPublicFn(contractName, "create-vault", [Cl.uint(TEST_WILL_ID)], wallet1);
    simnet.callPublicFn(contractName, "deposit", [Cl.uint(TEST_WILL_ID), Cl.uint(DEPOSIT_AMOUNT)], wallet1);

    const { result } = simnet.callPublicFn(
      contractName,
      "lock-vault",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );
    expect(result).toBeOk(Cl.bool(true));
  });

  it("gets vault balance", () => {
    simnet.callPublicFn(contractName, "create-vault", [Cl.uint(TEST_WILL_ID)], wallet1);
    simnet.callPublicFn(contractName, "deposit", [Cl.uint(TEST_WILL_ID), Cl.uint(DEPOSIT_AMOUNT)], wallet1);

    const { result } = simnet.callReadOnlyFn(
      contractName,
      "get-balance",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );
    expect(result).toBeOk(Cl.uint(DEPOSIT_AMOUNT));
  });

  it("prevents duplicate vault creation", () => {
    simnet.callPublicFn(contractName, "create-vault", [Cl.uint(TEST_WILL_ID)], wallet1);

    const { result } = simnet.callPublicFn(
      contractName,
      "create-vault",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );
    expect(result).toBeErr(ERR_VAULT_ALREADY_EXISTS);
  });
});
