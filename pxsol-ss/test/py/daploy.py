import pathlib
import subprocess
import sys

def deploy_with_pxsol():
    import pxsol
    pxsol.config.current.log = 1
    ada = pxsol.wallet.Wallet(pxsol.core.PriKey.int_decode(0x01))
    program_data = pathlib.Path('target/deploy/pxsol_ss.so').read_bytes()
    return ada.program_deploy(bytearray(program_data))

def ensure_build():
    so_path = pathlib.Path('target/deploy/pxsol_ss.so')
    if so_path.exists():
        return so_path
    r = subprocess.run(['cargo', 'build-sbf'], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(r.stderr or r.stdout)
    if not so_path.exists():
        raise FileNotFoundError('target/deploy/pxsol_ss.so')
    return so_path

def deploy_with_cli(url='localhost'):
    ensure_build()
    keypair = pathlib.Path('target/deploy/pxsol_ss-keypair.json')
    if not keypair.exists():
        r = subprocess.run([
            'solana-keygen','new','-o',str(keypair),
            '--no-bip39-passphrase','-f'
        ], capture_output=True, text=True)
        if r.returncode != 0:
            raise RuntimeError(r.stderr or r.stdout)
    # use CLI deploy
    r = subprocess.run([
        'solana','program','deploy','target/deploy/pxsol_ss.so',
        '--program-id',str(keypair),
        '--url',url
    ], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(r.stderr or r.stdout)
    r2 = subprocess.run(['solana-keygen','pubkey',str(keypair)], capture_output=True, text=True)
    if r2.returncode != 0:
        raise RuntimeError(r2.stderr or r2.stdout)
    return r2.stdout.strip()

def main():
    url = 'localhost'
    if len(sys.argv) > 1:
        url = sys.argv[1]
    try:
        pid = deploy_with_pxsol()
    except Exception:
        pid = deploy_with_cli(url)
    print(pid)

if __name__ == '__main__':
    main()
