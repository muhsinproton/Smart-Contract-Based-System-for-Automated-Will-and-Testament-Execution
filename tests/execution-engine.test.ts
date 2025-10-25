import { describe, expect, it } from "vitest";
import { Cl } from "@stacks/transactions";

const accounts = simnet.getAccounts();
const wallet1 = accounts.get("wallet_1")!;
const wallet2 = accounts.get("wallet_2")!;

const contractName = "execution-engine";

const ERR_ALREADY_EXECUTED = Cl.uint(403);

const TEST_WILL_ID = 1;

describe("Execution Engine Contract", () => {
  it("executes will successfully", () => {
    const { result } = simnet.callPublicFn(
      contractName,
      "execute-will",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );
    expect(result).toBeOk(Cl.bool(true));
  });

  it("gets execution status", () => {
    simnet.callPublicFn(contractName, "execute-will", [Cl.uint(TEST_WILL_ID)], wallet1);

    const { result } = simnet.callReadOnlyFn(
      contractName,
      "get-execution-status",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );

    expect(result).toBeSome(
      Cl.tuple({
        executed: Cl.bool(true),
        "executed-at": Cl.uint(simnet.blockHeight),
        executor: Cl.principal(wallet1),
      })
    );
  });

  it("checks if will is executed", () => {
    simnet.callPublicFn(contractName, "execute-will", [Cl.uint(TEST_WILL_ID)], wallet1);

    const { result } = simnet.callReadOnlyFn(
      contractName,
      "is-executed",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );
    expect(result).toBeBool(true);
  });

  it("prevents double execution", () => {
    simnet.callPublicFn(contractName, "execute-will", [Cl.uint(TEST_WILL_ID)], wallet1);

    const { result } = simnet.callPublicFn(
      contractName,
      "execute-will",
      [Cl.uint(TEST_WILL_ID)],
      wallet1
    );
    expect(result).toBeErr(ERR_ALREADY_EXECUTED);
  });
});
