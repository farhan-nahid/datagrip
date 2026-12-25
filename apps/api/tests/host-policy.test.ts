import { afterEach, describe, expect, it } from "bun:test";
import {
  classifyIpAddress,
  isMetadataHostname,
  resolveAndValidateHost,
  validateHostPolicy,
  validatePort,
} from "../src/database/host-policy";

const originalBlockPrivate = process.env.DATAGRIP_BLOCK_PRIVATE_NETWORKS;

afterEach(() => {
  if (originalBlockPrivate === undefined) {
    delete process.env.DATAGRIP_BLOCK_PRIVATE_NETWORKS;
  } else {
    process.env.DATAGRIP_BLOCK_PRIVATE_NETWORKS = originalBlockPrivate;
  }
});

describe("Host Policy & SSRF Protection", () => {
  it("blocks cloud metadata hostnames and IPs", () => {
    expect(isMetadataHostname("169.254.169.254")).toBe(true);
    expect(isMetadataHostname("metadata.google.internal")).toBe(true);
    expect(() => validateHostPolicy("169.254.169.254")).toThrow(/metadata/i);
    expect(() => validateHostPolicy("169.254.170.2")).toThrow(/metadata/i);
    expect(() => validateHostPolicy("100.100.100.200")).toThrow(/metadata/i);
    expect(() => validateHostPolicy("fd00:ec2::254")).toThrow(/metadata/i);
    expect(() => validateHostPolicy("metadata.google.internal")).toThrow(/metadata/i);
    expect(() => validateHostPolicy("::ffff:169.254.169.254")).toThrow(/metadata/i);
  });

  it("allows local and public hosts by default while classifying internal ranges", () => {
    expect(() => validateHostPolicy("localhost")).not.toThrow();
    expect(() => validateHostPolicy("127.0.0.1")).not.toThrow();
    expect(() => validateHostPolicy("8.8.8.8")).not.toThrow();
    expect(classifyIpAddress("10.0.0.1")?.blocked).toBe(true);
    expect(classifyIpAddress("10.0.0.1")?.alwaysBlocked).toBe(false);
    expect(classifyIpAddress("8.8.8.8")?.blocked).toBe(false);
  });

  it("blocks internal networks when DATAGRIP_BLOCK_PRIVATE_NETWORKS=true", () => {
    process.env.DATAGRIP_BLOCK_PRIVATE_NETWORKS = "true";
    expect(() => validateHostPolicy("127.0.0.1")).toThrow(/blocked/i);
    expect(() => validateHostPolicy("10.0.0.5")).toThrow(/blocked/i);
    expect(() => validateHostPolicy("192.168.1.10")).toThrow(/blocked/i);
    expect(() => validateHostPolicy("::1")).toThrow(/blocked/i);
    expect(() => validateHostPolicy("8.8.8.8")).not.toThrow();
  });

  it("resolves hostnames, blocks metadata DNS answers, and pins validated IP to prevent DNS rebinding", async () => {
    const publicLookup = async () => [
      { address: "2001:4860:4860::8888", family: 6 },
      { address: "93.184.216.34", family: 4 },
    ];
    const resolved = await resolveAndValidateHost("db.example.com", publicLookup);
    expect(resolved.pinnedAddress).toBe("93.184.216.34");
    expect(resolved.pinnedFamily).toBe(4);
    expect(resolved.addresses.length).toBe(2);

    const metadataRebindLookup = async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "169.254.169.254", family: 4 },
    ];
    await expect(
      resolveAndValidateHost("rebind.evil.test", metadataRebindLookup),
    ).rejects.toThrow(/metadata/i);
  });

  it("validates database ports", () => {
    expect(() => validatePort(5432)).not.toThrow();
    expect(() => validatePort(3306)).not.toThrow();
    expect(() => validatePort(0)).toThrow(/Invalid database port/i);
    expect(() => validatePort(70000)).toThrow(/Invalid database port/i);
    expect(() => validatePort(3.14)).toThrow(/Invalid database port/i);
  });
});
